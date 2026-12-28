'use strict';
/*
 * Connect TV – servidor de playlist
 * Node puro (sem dependências). Loga na API Connect TV, mantém o token
 * renovado e serve um M3U estável por assinante. As URLs de stream do M3U
 * apontam para ESTE servidor, que redireciona na hora para o stream com
 * token fresco — a lista nunca expira e o token nunca vai para o cliente.
 */
const http  = require('http');
const https = require('https');
const fs    = require('fs');
const path  = require('path');
const { URL } = require('url');
const zlib  = require('zlib');

let CFG;
try { CFG = JSON.parse(fs.readFileSync(process.env.CONFIG_PATH || path.join(__dirname, 'config.json'), 'utf8')); }
catch (e) {
  console.warn('[aviso] config.json nao encontrado ou invalido (' + e.message + '). Subindo com configuracao padrao; copie config.example.json para config.json.');
  CFG = { subscribers: {} };
}
CFG.subscribers = CFG.subscribers || {};
const API = (CFG.apiBase || 'https://tv.cnnct.net.br').replace(/\/$/, '');
const PORT = process.env.PORT || CFG.port || 8080;
const PUBLIC = (process.env.PUBLIC_BASE || CFG.publicBase || `http://localhost:${PORT}`).replace(/\/$/, '');
const ADMIN_USER = process.env.ADMIN_USER || 'admin';
const ADMIN_PASS = process.env.ADMIN_PASSWORD || '';
const IS_LOCAL = /^https?:\/\/(localhost|127\.)/.test(PUBLIC);
const crypto = require('crypto');
const ALLOWED_ORIGINS = ['capacitor://localhost', 'https://localhost', 'http://localhost', PUBLIC];
function safeEq(a, b) { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && crypto.timingSafeEqual(x, y); }
function adminOk(rq) {
  if (!ADMIN_PASS) return IS_LOCAL;            // sem senha: so liberado em localhost
  const h = rq.headers.authorization || '';
  if (!h.startsWith('Basic ')) return false;
  const [u, ...p] = Buffer.from(h.slice(6), 'base64').toString().split(':');
  return safeEq(u, ADMIN_USER) && safeEq(p.join(':'), ADMIN_PASS);
}
const REFRESH_SKEW = 120;        // renova 2 min antes de expirar
const CH_TTL = (CFG.channelsTtl || 300) * 1000;

// ---- HTTP helper ---------------------------------------------------------
// conexao reaproveitada com a API (evita um handshake TLS novo a cada chamada)
const AGENT = new https.Agent({ keepAlive: true, maxSockets: 32, keepAliveMsecs: 15000 });
function req(method, urlStr, { headers = {}, body } = {}) {
  return new Promise((resolve, reject) => {
    const u = new URL(urlStr);
    const data = body == null ? null : (typeof body === 'string' ? body : JSON.stringify(body));
    if (data != null && !headers['content-type']) headers['content-type'] = 'application/json';
    const r = https.request({
      hostname: u.hostname, port: u.port || 443, path: u.pathname + u.search, agent: AGENT,
      method, headers: { accept: 'application/json', 'x-app-type': 'app', ...headers },
    }, res => {
      let buf = '';
      res.on('data', d => buf += d);
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: buf }));
    });
    r.on('error', reject);
    r.setTimeout(20000, () => r.destroy(new Error('timeout')));
    if (data != null) r.write(data);
    r.end();
  });
}
const now = () => Math.floor(Date.now() / 1000);
function jwtExp(tok) { try { return JSON.parse(Buffer.from(tok.split('.')[1], 'base64').toString()).exp; } catch { return 0; } }

// ---- Sessão por assinante ------------------------------------------------
const sessions = new Map(); // key -> { token, rtoken, exp, channels, channelsAt, p }

async function login(sub) {
  const r = await req('POST', `${API}/auth`, {
    body: { username: sub.username, password: sub.password, location: { latitude: null, longitude: null } },
  });
  if (r.status !== 200) throw new Error(`login ${sub.username}: HTTP ${r.status} ${r.body.slice(0,120)}`);
  const j = JSON.parse(r.body);
  if (!j.token) throw new Error(`login ${sub.username}: resposta sem token`);
  return { token: j.token, rtoken: j.rtoken, exp: jwtExp(j.token) };
}
async function refresh(st) {
  if (!st.rtoken || jwtExp(st.rtoken) <= now() + REFRESH_SKEW) return null; // rtoken morto → relogar
  const r = await req('POST', `${API}/auth`, { body: { token: st.rtoken } });
  if (r.status !== 200) return null;
  const j = JSON.parse(r.body);
  return j.token ? { token: j.token, rtoken: st.rtoken, exp: jwtExp(j.token) } : null;
}
const inflight = new Map();   // junta pedidos simultaneos numa so chamada a API
function once(id, fn) {
  if (inflight.has(id)) return inflight.get(id);
  const p = fn().finally(() => inflight.delete(id));
  inflight.set(id, p);
  return p;
}
function ensureToken(key) {
  const st = sessions.get(key);
  if (st && st.exp > now() + REFRESH_SKEW) return Promise.resolve(st);   // caminho rapido, sem esperar
  return once('tok:' + key, () => ensureToken_(key));
}
async function ensureToken_(key) {
  const sub = CFG.subscribers[key];
  if (!sub) throw Object.assign(new Error('assinante desconhecido'), { code: 404 });
  let st = sessions.get(key);
  if (st && st.exp > now() + REFRESH_SKEW) return st;                 // ainda válido
  // tenta renovar pelo rtoken; se falhar, login completo
  let fresh = null;
  if (st) { try { fresh = await refresh(st); } catch {} }
  if (!fresh) fresh = await login(sub);
  st = { ...(st || {}), ...fresh };
  sessions.set(key, st);
  return st;
}
const CH_STALE = 6 * 3600e3;   // lista vencida ainda serve por ate 6 h enquanto atualiza por tras
async function fetchChannels(key) {
  const st = await ensureToken(key);
  const r = await req('GET', `${API}/channels?t=${encodeURIComponent(st.token)}`);
  if (r.status !== 200) throw new Error(`channels: HTTP ${r.status}`);
  const s = sessions.get(key) || st;
  s.channels = JSON.parse(r.body); s.channelsAt = Date.now(); s.chCache = null;
  return s.channels;
}
async function getChannels(key) {
  if (!CFG.subscribers[key]) throw Object.assign(new Error('assinante desconhecido'), { code: 404 });
  const st = sessions.get(key), age = st && st.channels ? Date.now() - st.channelsAt : Infinity;
  if (age < CH_TTL) return st.channels;                       // fresca: responde da memoria
  if (age < CH_STALE) {                                       // vencida: responde ja e atualiza em segundo plano
    once('ch:' + key, () => fetchChannels(key)).catch(e => console.warn('[canais]', e.message));
    return st.channels;
  }
  return once('ch:' + key, () => fetchChannels(key));         // sem lista: espera (uma chamada so)
}

// ---- M3U -----------------------------------------------------------------
function buildM3U(key, channels) {
  const out = ['#EXTM3U'];
  for (const c of channels) {
    if (c.status && c.status !== 'on') continue;
    if (!c.hls) continue;
    const logo = c.logo ? (c.logo.startsWith('http') ? c.logo : API + c.logo) : '';
    const group = (c.categories_names && c.categories_names[0] && c.categories_names[0].name) || 'Connect TV';
    const name = c.name || c.uid;
    out.push(`#EXTINF:-1 tvg-id="${c.uid}" tvg-name="${esc(name)}" tvg-logo="${logo}" tvg-chno="${c.number || ''}" group-title="${esc(group)}",${name}`);
    out.push(`${PUBLIC}/s/${key}/${c.uid}.m3u8`);  // aponta para ESTE servidor
  }
  return out.join('\n') + '\n';
}
const esc = s => String(s).replace(/"/g, "'");

// ---- Modo CLI: node connect.js --dump <key>  (M3U com token embutido) ----
if (process.argv[2] === '--dump') {
  const key = process.argv[3];
  (async () => {
    try {
      const st = await ensureToken(key);
      const ch = await getChannels(key);
      const out = ['#EXTM3U'];
      for (const c of ch) {
        if ((c.status && c.status !== 'on') || !c.hls) continue;
        const logo = c.logo ? (c.logo.startsWith('http') ? c.logo : API + c.logo) : '';
        const group = (c.categories_names && c.categories_names[0] && c.categories_names[0].name) || 'Connect TV';
        out.push(`#EXTINF:-1 tvg-id="${c.uid}" tvg-name="${esc(c.name)}" tvg-logo="${logo}" tvg-chno="${c.number||''}" group-title="${esc(group)}",${c.name}`);
        out.push(`${API}/media/n/${c.uid}/a/playlist.m3u8?ch=${c.uid}&t=${encodeURIComponent(st.token)}`);
      }
      process.stdout.write(out.join('\n') + '\n');
    } catch (e) { console.error('erro:', e.message); process.exit(1); }
  })();
  return;
}

// ---- Telemetria e avisos (painel ADM) -------------------------------------
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const CFG_PATH = process.env.CONFIG_PATH || path.join(__dirname, 'config.json');
const KEEP_MS = 14 * 86400e3;                 // guarda 14 dias de historico
try { fs.mkdirSync(DATA_DIR, { recursive: true }); } catch {}
const TM_FILE = path.join(DATA_DIR, 'telemetry.jsonl');
const NOTICE_FILE = path.join(DATA_DIR, 'notice.json');
let TM = [];                                   // registros de sessoes de reproducao
try {
  TM = fs.readFileSync(TM_FILE, 'utf8').split('\n').filter(Boolean).map(l => { try { return JSON.parse(l); } catch { return null; } })
    .filter(r => r && r.at > Date.now() - KEEP_MS);
  fs.writeFileSync(TM_FILE, TM.map(r => JSON.stringify(r)).join('\n') + (TM.length ? '\n' : ''));
} catch {}
let NOTICE = { id: 0, text: '', level: 'info', active: false };
try { NOTICE = JSON.parse(fs.readFileSync(NOTICE_FILE, 'utf8')); } catch {}

// controle remoto dos aplicativos (aba "Aplicativos" do painel)
const APPS_FILE = path.join(DATA_DIR, 'apps.json');
const APP_PLATS = ['android', 'androidtv', 'firetv', 'ios', 'tizen', 'webos'];
let APPS = { maintenance: { active: false, text: '' }, support: '', hidden: [], versions: {} };
try { APPS = cleanApps(JSON.parse(fs.readFileSync(APPS_FILE, 'utf8'))); } catch {}
function cleanApps(b) {
  b = b && typeof b === 'object' ? b : {};
  const m = b.maintenance || {}, ver = v => (/^\d{1,4}(\.\d{1,4}){0,3}$/.test(v || '') ? v : ''), versions = {};
  for (const p of APP_PLATS) {
    const x = (b.versions || {})[p] || {}, url = String(x.url || '').trim();
    versions[p] = { min: ver(x.min), latest: ver(x.latest), url: /^https:\/\/[^\s"'<>]{4,300}$/.test(url) ? url : '' };
  }
  const hidden = [...new Set((Array.isArray(b.hidden) ? b.hidden : []).map(x => String(x).trim()).filter(x => /^\d{1,5}$/.test(x)))].slice(0, 500);
  return { maintenance: { active: !!m.active, text: String(m.text || '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 300) },
    support: String(b.support || '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 80), hidden, versions };
}

const num = (v, max) => { v = Number(v); return Number.isFinite(v) ? Math.max(0, Math.min(max, v)) : 0; };
const txt = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u001f]/g, ' ').slice(0, n);
const rate = new Map();                        // limite simples por IP: 60 envios / minuto
function limited(ip) {
  const t = Date.now(), r = rate.get(ip) || { t, n: 0 };
  if (t - r.t > 60000) { r.t = t; r.n = 0 }
  r.n++; rate.set(ip, r);
  if (rate.size > 5000) for (const [k, v] of rate) if (t - v.t > 60000) rate.delete(k);
  return r.n > 60;
}
function addTelemetry(b) {
  const w = num(b.watch, 86400), st = num(b.stallMs, 86400e3);
  const r = {
    at: Date.now(), user: txt(b.user, 60).toLowerCase(), ch: txt(b.ch, 40), name: txt(b.name, 60),
    dev: ['tv', 'mobile', 'web', 'app'].includes(b.dev) ? b.dev : 'web', plat: txt(b.plat, 20).toLowerCase(),
    ttff: b.ttff == null ? null : num(b.ttff, 120000), stalls: num(b.stalls, 1000), stallMs: st,
    sw: num(b.sw, 1000), watch: w, h: num(b.h, 4320), bw: num(b.bw, 1e10), net: txt(b.net, 12),
    fail: b.fail ? 1 : 0, v: txt(b.v, 12),
  };
  if (!r.user || (r.watch < 3 && !r.fail)) return false;
  TM.push(r);
  if (TM.length > 60000) TM = TM.slice(-50000);
  fs.appendFile(TM_FILE, JSON.stringify(r) + '\n', () => {});
  return true;
}
// resumo por cliente numa janela de horas
function summarize(hours) {
  const since = Date.now() - hours * 3600e3, by = new Map();
  for (const r of TM) {
    if (r.at < since) continue;
    const u = by.get(r.user) || { user: r.user, sessions: 0, watch: 0, stalls: 0, stallMs: 0, fails: 0, ttffSum: 0, ttffN: 0, bwSum: 0, bwN: 0, hSum: 0, hN: 0, last: 0, dev: '', net: '', chans: {} };
    u.sessions++; u.watch += r.watch; u.stalls += r.stalls; u.stallMs += r.stallMs; u.fails += r.fail;
    if (r.ttff != null) { u.ttffSum += r.ttff; u.ttffN++ }
    if (r.bw) { u.bwSum += r.bw; u.bwN++ }
    if (r.h) { u.hSum += r.h; u.hN++ }
    if (r.at >= u.last) { u.last = r.at; u.dev = r.dev; u.net = r.net; u.plat = r.plat }
    if (r.name) u.chans[r.name] = (u.chans[r.name] || 0) + r.stalls + r.fail * 3;
    by.set(r.user, u);
  }
  return [...by.values()].map(u => {
    const bufPct = u.watch ? (u.stallMs / 1000) / u.watch * 100 : 0;
    const perHour = u.watch ? u.stalls / (u.watch / 3600) : 0;
    const status = (u.fails >= 2 && u.fails / u.sessions > .15) || bufPct > 2 || perHour > 8 ? 'ruim'
      : (u.fails || bufPct > .5 || perHour > 2) ? 'atencao' : 'otimo';
    const worst = Object.entries(u.chans).sort((a, b) => b[1] - a[1]).filter(x => x[1] > 0)[0];
    return { user: u.user, status, sessions: u.sessions, watchH: +(u.watch / 3600).toFixed(2), stalls: u.stalls,
      stallsPerHour: +perHour.toFixed(1), bufferingPct: +bufPct.toFixed(2), fails: u.fails,
      ttff: u.ttffN ? Math.round(u.ttffSum / u.ttffN) : null, bwMbps: u.bwN ? +(u.bwSum / u.bwN / 1e6).toFixed(1) : null,
      height: u.hN ? Math.round(u.hSum / u.hN) : null, last: u.last, dev: u.dev, plat: u.plat || '', net: u.net, worstChannel: worst ? worst[0] : null };
  }).sort((a, b) => ({ ruim: 0, atencao: 1, otimo: 2 })[a.status] - ({ ruim: 0, atencao: 1, otimo: 2 })[b.status] || b.last - a.last);
}
function readBody(rq, max = 20000) {
  return new Promise((ok, no) => { let b = ''; rq.on('data', d => { b += d; if (b.length > max) { no(Object.assign(new Error('grande'), { code: 413 })); rq.destroy() } }); rq.on('end', () => ok(b)); rq.on('error', no) });
}
function saveCfg() { fs.writeFileSync(CFG_PATH, JSON.stringify(CFG, null, 2), { mode: 0o600 }); }

// ---- Servidor ------------------------------------------------------------
const DOWNLOADS = require('./downloads');   // /downloads, /apk, /download/*, PWA
http.createServer(async (rq, rs) => {
  try {
    const u = new URL(rq.url, PUBLIC);
    const parts = u.pathname.split('/').filter(Boolean);
    const org = rq.headers.origin;
    if (org && ALLOWED_ORIGINS.includes(org)) {
      rs.setHeader('access-control-allow-origin', org); rs.setHeader('vary', 'Origin');
      rs.setHeader('access-control-allow-headers', 'content-type,authorization,x-requested-with'); rs.setHeader('access-control-allow-methods', 'GET,POST,OPTIONS');
      if (rq.method === 'OPTIONS') { rs.writeHead(204); return rs.end(); }
    }

    if (u.pathname === '/health') return send(rs, 200, { ok: true, subscribers: Object.keys(CFG.subscribers).length });
    // pagina de downloads, PWA (manifest/service worker) e pacotes dos apps em download/
    if (DOWNLOADS.handle(rq, rs, u)) return;

    // /playlist.m3u?key=...
    if (u.pathname === '/playlist.m3u') {
      const key = u.searchParams.get('key');
      const ch = await getChannels(key);
      return sendBuf(rs, 200, { 'content-type': 'audio/x-mpegurl; charset=utf-8', 'cache-control': 'private, max-age=60',
        'content-disposition': 'inline; filename="connect-tv.m3u"' }, buildM3U(key, ch));
    }
    // /s/<key>/<uid>.m3u8  -> 302 para o stream com token fresco
    if (parts[0] === 's' && parts.length === 3) {
      const key = parts[1];
      const uid = parts[2].replace(/\.m3u8$/, '');
      const st = await ensureToken(key);
      const target = `${API}/media/n/${uid}/a/playlist.m3u8?ch=${uid}&t=${encodeURIComponent(st.token)}`;
      rs.writeHead(302, { location: target, 'cache-control': 'no-store' }); return rs.end();
    }
    // estáticos do painel (ex.: /vendor/hls.min.js)
    if (parts[0] === 'vendor' || parts[0] === 'assets') {
      const safe = parts.map(p => p.replace(/[^\w.@-]/g, '')).join('/');
      const fp = path.join(PUB, safe);
      if (fp.startsWith(PUB + path.sep) && fs.existsSync(fp) && fs.statSync(fp).isFile()) return serveFile(rq, rs, fp, ASSET_CACHE);
    }
    if (u.pathname === '/app') return serveFile(rq, rs, path.join(PUB, 'app.html'), HTML_CACHE);
    // ---- app: telemetria (publica, validada e limitada) e aviso ----
    if (u.pathname === '/api/telemetry' || u.pathname === '/api/notice' || u.pathname === '/api/config') {
      rs.setHeader('access-control-allow-origin', '*'); rs.removeHeader('vary');
      if (rq.method === 'OPTIONS') { rs.setHeader('access-control-allow-headers', 'content-type'); rs.writeHead(204); return rs.end(); }
    }
    if (u.pathname === '/api/telemetry' && rq.method === 'POST') {
      const ip = rq.headers['x-forwarded-for'] ? String(rq.headers['x-forwarded-for']).split(',')[0].trim() : rq.socket.remoteAddress;
      if (limited(ip)) return send(rs, 429, { error: 'limite' });
      let b; try { b = JSON.parse(await readBody(rq)); } catch { return send(rs, 400, { error: 'json' }); }
      return send(rs, 200, { ok: addTelemetry(b || {}) });
    }
    if (u.pathname === '/api/notice') {
      rs.setHeader('cache-control', 'no-store');
      return send(rs, 200, NOTICE.active && NOTICE.text ? { id: NOTICE.id, text: NOTICE.text, level: NOTICE.level } : { id: 0 });
    }
    if (u.pathname === '/api/config') {
      const p = u.searchParams.get('plat');
      rs.setHeader('cache-control', 'no-store');
      return send(rs, 200, { maintenance: APPS.maintenance, support: APPS.support, hidden: APPS.hidden, version: APPS.versions[APP_PLATS.includes(p) ? p : ''] || {} });
    }
    // ---- API do painel ADM (Basic auth + cabecalho anti-CSRF nos POST/DELETE) ----
    if (parts[0] === 'admin' && parts[1] === 'api') {
      if (!adminOk(rq)) { rs.writeHead(401, { 'www-authenticate': 'Basic realm="Connect TV Admin"' }); return rs.end(); }
      if (rq.method !== 'GET' && rq.headers['x-requested-with'] !== 'admin') return send(rs, 403, { error: 'csrf' });
      if (parts[2] === 'overview') {
        const hours = Math.min(336, Math.max(1, +u.searchParams.get('h') || 24));
        const rows = summarize(hours);
        const tot = { clients: rows.length, ruim: rows.filter(r => r.status === 'ruim').length, atencao: rows.filter(r => r.status === 'atencao').length,
          otimo: rows.filter(r => r.status === 'otimo').length, watchH: +rows.reduce((a, r) => a + r.watchH, 0).toFixed(1),
          sessions: rows.reduce((a, r) => a + r.sessions, 0), fails: rows.reduce((a, r) => a + r.fails, 0) };
        const since = Date.now() - hours * 3600e3, tt = TM.filter(r => r.at >= since && r.ttff != null).map(r => r.ttff).sort((a, b) => a - b);
        tot.ttffMedian = tt.length ? tt[Math.floor(tt.length / 2)] : null;
        tot.ttffP90 = tt.length ? tt[Math.floor(tt.length * .9)] : null;
        const chs = {}; for (const r of TM) if (r.at >= since && r.name) { const c = chs[r.name] || (chs[r.name] = { name: r.name, watch: 0, stalls: 0, fails: 0 }); c.watch += r.watch; c.stalls += r.stalls; c.fails += r.fail }
        const channels = Object.values(chs).map(c => ({ ...c, stallsPerHour: c.watch ? +(c.stalls / (c.watch / 3600)).toFixed(1) : 0 }))
          .sort((a, b) => b.stallsPerHour - a.stallsPerHour).slice(0, 10);
        const pls = {}; for (const r of TM) if (r.at >= since) { const k = r.plat || r.dev || 'web', c = pls[k] || (pls[k] = { plat: k, users: new Set(), sessions: 0, watch: 0, stalls: 0, stallMs: 0, fails: 0, tt: [] }); c.users.add(r.user); c.sessions++; c.watch += r.watch; c.stalls += r.stalls; c.stallMs += r.stallMs; c.fails += r.fail; if (r.ttff != null) c.tt.push(r.ttff) }
        const platforms = Object.values(pls).map(c => { c.tt.sort((x, y) => x - y); return { plat: c.plat, clients: c.users.size, sessions: c.sessions, watchH: +(c.watch / 3600).toFixed(2),
          stallsPerHour: c.watch ? +(c.stalls / (c.watch / 3600)).toFixed(1) : 0, bufferingPct: c.watch ? +((c.stallMs / 1000) / c.watch * 100).toFixed(2) : 0, fails: c.fails, ttff: c.tt.length ? c.tt[Math.floor(c.tt.length / 2)] : null }; })
          .sort((x, y) => y.watchH - x.watchH);
        return send(rs, 200, { hours, totals: tot, clients: rows, channels, platforms, notice: NOTICE });
      }
      if (parts[2] === 'sessions') {
        const user = (u.searchParams.get('user') || '').toLowerCase();
        return send(rs, 200, TM.filter(r => !user || r.user === user).slice(-60).reverse());
      }
      if (parts[2] === 'subscribers') {
        if (rq.method === 'GET') return send(rs, 200, Object.entries(CFG.subscribers).map(([key, s]) => ({ key, username: s.username, playlist: `${PUBLIC}/playlist.m3u?key=${encodeURIComponent(key)}` })));
        if (rq.method === 'POST') {
          const b = JSON.parse(await readBody(rq));
          const username = txt(b.username, 60).trim(), password = txt(b.password, 100);
          if (!username || !password) return send(rs, 400, { error: 'usuario e senha obrigatorios' });
          const key = /^[\w-]{8,64}$/.test(b.key || '') ? b.key : crypto.randomBytes(12).toString('hex');
          CFG.subscribers[key] = { username, password }; sessions.delete(key); saveCfg();
          return send(rs, 200, { ok: true, key });
        }
        if (rq.method === 'DELETE' && parts[3]) { delete CFG.subscribers[parts[3]]; sessions.delete(parts[3]); saveCfg(); return send(rs, 200, { ok: true }); }
      }
      if (parts[2] === 'apps') {
        if (rq.method === 'POST') {
          APPS = cleanApps(JSON.parse(await readBody(rq)));
          fs.writeFileSync(APPS_FILE, JSON.stringify(APPS));
        }
        const since = Date.now() - 7 * 86400e3, lastBy = new Map();   // ultima versao vista de cada cliente em cada plataforma (7 dias)
        for (const r of TM) if (r.at >= since) lastBy.set(r.user + '|' + r.plat, r);
        const use = {}; for (const r of lastBy.values()) { const k = r.plat + '|' + r.v; use[k] = use[k] || { plat: r.plat, v: r.v, clients: 0 }; use[k].clients++ }
        return send(rs, 200, { apps: APPS, inUse: Object.values(use).sort((a, b) => b.clients - a.clients) });
      }
      if (parts[2] === 'notice' && rq.method === 'POST') {
        const b = JSON.parse(await readBody(rq));
        NOTICE = { id: Date.now(), text: txt(b.text, 300).trim(), level: ['info', 'warn', 'bad'].includes(b.level) ? b.level : 'info', active: !!b.active && !!txt(b.text, 300).trim() };
        fs.writeFileSync(NOTICE_FILE, JSON.stringify(NOTICE));
        return send(rs, 200, { ok: true, notice: NOTICE });
      }
      return send(rs, 404, { error: 'not found' });
    }
    // site publico (pagina inicial)
    if (u.pathname === '/' || u.pathname === '/index.html') {
      return serveFile(rq, rs, path.join(PUB, 'site.html'), HTML_CACHE);
    }
    if (u.pathname === '/termos') {
      return serveFile(rq, rs, path.join(PUB, 'termos.html'), HTML_CACHE);
    }
    if (u.pathname === '/privacidade') {
      return serveFile(rq, rs, path.join(PUB, 'privacidade.html'), HTML_CACHE);
    }
    // download do APK (coloque o arquivo em download/connect-tv.apk)
    if (u.pathname === '/download/connect-tv.apk') {
      const f = path.join(__dirname, 'download', 'connect-tv.apk');
      if (fs.existsSync(f)) {
        const st = fs.statSync(f);
        rs.writeHead(200, { 'content-type': 'application/vnd.android.package-archive', 'content-length': st.size, 'content-disposition': 'attachment; filename="connect-tv.apk"' });
        if (rq.method === 'HEAD') return rs.end();
        return fs.createReadStream(f).pipe(rs);
      }
      return send(rs, 404, { error: 'apk nao publicado' });
    }
    // painel admin (protegido por senha fora do localhost)
    if (u.pathname === '/admin') {
      if (!adminOk(rq)) {
        const msg = ADMIN_PASS ? 'Autenticacao necessaria' : 'Defina ADMIN_PASSWORD para liberar o painel';
        rs.writeHead(ADMIN_PASS ? 401 : 403, { 'www-authenticate': 'Basic realm="Connect TV Admin"', 'content-type': 'text/plain; charset=utf-8' });
        return rs.end(msg);
      }
      return serveFile(rq, rs, path.join(PUB, 'admin.html'), 'private, no-cache');
    }
    // API p/ o painel: lista de canais em JSON
    if (u.pathname === '/api/channels') {
      const key = u.searchParams.get('key');
      const ch = await getChannels(key);
      const st = sessions.get(key);
      if (st && st.chCache && st.chCache.src === ch) return send(rs, 200, st.chCache.out);   // lista ja montada
      const list = ch.filter(c => (!c.status || c.status === 'on') && c.hls).map(c => ({
        uid: c.uid, name: c.name, number: c.number,
        logo: c.logo ? (c.logo.startsWith('http') ? c.logo : API + c.logo) : '',
        group: (c.categories_names && c.categories_names[0] && c.categories_names[0].name) || 'Connect TV',
      }));
      const out = { count: list.length, playlist: `${PUBLIC}/playlist.m3u?key=${encodeURIComponent(key)}`, channels: list };
      if (st) st.chCache = { src: ch, out };
      return send(rs, 200, out);
    }
    send(rs, 404, { error: 'not found' });
  } catch (e) {
    send(rs, e.code === 404 || e.code === 413 ? e.code : e instanceof SyntaxError ? 400 : 502, { error: String(e.message || e) });
  }
}).listen(PORT, () => {
  console.log(`Connect TV em ${PUBLIC} (porta ${PORT})`);
  const chk = (ok, m) => console.log((ok ? '  ok    ' : '  FALTA ') + m);
  chk(fs.existsSync(path.join(__dirname, 'public', 'app.html')), 'public/app.html (o app)');
  chk(fs.existsSync(path.join(__dirname, 'public', 'admin.html')), 'public/admin.html (o painel)');
  chk(fs.existsSync(path.join(__dirname, 'public', 'vendor', 'hls.min.js')), 'public/vendor/hls.min.js (o player)');
  chk(!!ADMIN_PASS, 'ADMIN_PASSWORD definida (sem ela o /admin fica bloqueado)');
  try { fs.accessSync(DATA_DIR, fs.constants.W_OK); chk(true, 'pasta de dados gravavel: ' + DATA_DIR); } catch { chk(false, 'pasta de dados sem permissao de escrita: ' + DATA_DIR); }
}).on('error', e => { console.error(e.code === 'EADDRINUSE' ? `A porta ${PORT} ja esta em uso. Troque a porta (variavel PORT) e o proxy.` : e.message); process.exit(1); });

// ---- Resposta comprimida + arquivos estaticos em memoria -----------------
function pickEnc(rq) {
  const ae = String((rq && rq.headers['accept-encoding']) || '');
  return /\bbr\b/.test(ae) ? 'br' : /\bgzip\b/.test(ae) ? 'gzip' : null;
}
function compress(buf, enc) {
  return enc === 'br'
    ? zlib.brotliCompressSync(buf, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 5, [zlib.constants.BROTLI_PARAM_SIZE_HINT]: buf.length } })
    : zlib.gzipSync(buf, { level: 6 });
}
// envia texto/JSON comprimindo quando vale a pena (> 1 KB e o cliente aceita)
function sendBuf(rs, code, headers, body) {
  let buf = Buffer.isBuffer(body) ? body : Buffer.from(String(body));
  const enc = buf.length > 1024 ? pickEnc(rs.req) : null;
  if (enc) { buf = compress(buf, enc); headers['content-encoding'] = enc; headers.vary = headers.vary || 'Accept-Encoding'; }
  headers['content-length'] = buf.length;
  rs.writeHead(code, headers);
  rs.end(rs.req && rs.req.method === 'HEAD' ? undefined : buf);
}
function send(rs, code, obj) { sendBuf(rs, code, { 'content-type': 'application/json; charset=utf-8' }, JSON.stringify(obj)); }

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.json': 'application/json; charset=utf-8', '.ico': 'image/x-icon', '.webp': 'image/webp' };
const COMPRESSIBLE = /\.(html|js|css|svg|json)$/;
const FILES = new Map();   // caminho -> { mtime, raw, gz, br, etag, type }
// le o arquivo uma vez, guarda em memoria ja comprimido; recarrega sozinho se o arquivo mudar (git pull)
function loadFile(fp) {
  const st = fs.statSync(fp);
  let f = FILES.get(fp);
  if (f && f.mtime === st.mtimeMs && f.size === st.size) return f;
  const raw = fs.readFileSync(fp);
  f = { mtime: st.mtimeMs, size: st.size, raw, type: TYPES[path.extname(fp).toLowerCase()] || 'application/octet-stream',
    etag: '"' + crypto.createHash('sha1').update(raw).digest('base64url').slice(0, 16) + '"' };
  if (COMPRESSIBLE.test(fp) && raw.length > 1024) {
    f.gz = zlib.gzipSync(raw, { level: 9 });
    f.br = zlib.brotliCompressSync(raw, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 11, [zlib.constants.BROTLI_PARAM_SIZE_HINT]: raw.length } });
  }
  FILES.set(fp, f);
  return f;
}
// cacheControl: 'no-cache' para HTML (revalida com ETag, 304 barato) ou max-age longo para assets
function serveFile(rq, rs, fp, cacheControl, extra = {}) {
  const f = loadFile(fp);
  const h = { 'content-type': f.type, 'cache-control': cacheControl, etag: f.etag, ...extra };
  if (f.gz) h.vary = 'Accept-Encoding';
  if (rq.headers['if-none-match'] === f.etag) { rs.writeHead(304, h); return rs.end(); }
  const enc = f.gz ? pickEnc(rq) : null, body = enc === 'br' ? f.br : enc === 'gzip' ? f.gz : f.raw;
  if (enc) h['content-encoding'] = enc;
  h['content-length'] = body.length;
  rs.writeHead(200, h);
  rs.end(rq.method === 'HEAD' ? undefined : body);
}
const PUB = path.join(__dirname, 'public');
const HTML_CACHE = 'no-cache';                                  // sempre confere, mas 304 se nao mudou
const ASSET_CACHE = 'public, max-age=604800, stale-while-revalidate=86400';   // 7 dias
