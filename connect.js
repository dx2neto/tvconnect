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
function req(method, urlStr, { headers = {}, body } = {}) {
  return new Promise((resolve, reject) => {
    const u = new URL(urlStr);
    const data = body == null ? null : (typeof body === 'string' ? body : JSON.stringify(body));
    if (data != null && !headers['content-type']) headers['content-type'] = 'application/json';
    const r = https.request({
      hostname: u.hostname, port: u.port || 443, path: u.pathname + u.search,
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
async function ensureToken(key) {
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
async function getChannels(key) {
  const st = await ensureToken(key);
  if (st.channels && Date.now() - st.channelsAt < CH_TTL) return st.channels;
  const r = await req('GET', `${API}/channels?t=${encodeURIComponent(st.token)}`);
  if (r.status !== 200) throw new Error(`channels: HTTP ${r.status}`);
  st.channels = JSON.parse(r.body); st.channelsAt = Date.now();
  return st.channels;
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
      rs.writeHead(200, { 'content-type': 'audio/x-mpegurl; charset=utf-8',
        'content-disposition': 'inline; filename="connect-tv.m3u"' });
      return rs.end(buildM3U(key, ch));
    }
    // /s/<key>/<uid>.m3u8  -> 302 para o stream com token fresco
    if (parts[0] === 's' && parts.length === 3) {
      const key = parts[1];
      const uid = parts[2].replace(/\.m3u8$/, '');
      const st = await ensureToken(key);
      const target = `${API}/media/n/${uid}/a/playlist.m3u8?ch=${uid}&t=${encodeURIComponent(st.token)}`;
      rs.writeHead(302, { location: target }); return rs.end();
    }
    // estáticos do painel (ex.: /vendor/hls.min.js)
    if (parts[0] === 'vendor' || parts[0] === 'assets') {
      const safe = parts.map(p => p.replace(/[^\w.@-]/g, '')).join('/');
      const fp = path.join(__dirname, 'public', safe);
      if (fp.startsWith(path.join(__dirname, 'public')) && fs.existsSync(fp)) {
        const ext = path.extname(fp).toLowerCase();
        const ct = ext === '.js' ? 'application/javascript' : ext === '.css' ? 'text/css' : ext === '.png' ? 'image/png' : 'application/octet-stream';
        rs.writeHead(200, { 'content-type': ct, 'cache-control': 'public, max-age=86400' });
        return rs.end(fs.readFileSync(fp));
      }
    }
    if (u.pathname === '/app') {
      rs.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); return rs.end(fs.readFileSync(path.join(__dirname, 'public', 'app.html'), 'utf8'));
    }
    // ---- app: telemetria (publica, validada e limitada) e aviso ----
    if (u.pathname === '/api/telemetry' || u.pathname === '/api/notice') {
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
      rs.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-cache' });
      return rs.end(fs.readFileSync(path.join(__dirname, 'public', 'site.html'), 'utf8'));
    }
    if (u.pathname === '/privacidade') {
      rs.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      return rs.end(fs.readFileSync(path.join(__dirname, 'public', 'privacidade.html'), 'utf8'));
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
      const html = fs.readFileSync(path.join(__dirname, 'public', 'admin.html'), 'utf8');
      rs.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); return rs.end(html);
    }
    // API p/ o painel: lista de canais em JSON
    if (u.pathname === '/api/channels') {
      const key = u.searchParams.get('key');
      const ch = await getChannels(key);
      const list = ch.filter(c => (!c.status || c.status === 'on') && c.hls).map(c => ({
        uid: c.uid, name: c.name, number: c.number,
        logo: c.logo ? (c.logo.startsWith('http') ? c.logo : API + c.logo) : '',
        group: (c.categories_names && c.categories_names[0] && c.categories_names[0].name) || 'Connect TV',
      }));
      return send(rs, 200, { count: list.length, playlist: `${PUBLIC}/playlist.m3u?key=${encodeURIComponent(key)}`, channels: list });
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

function send(rs, code, obj) { rs.writeHead(code, { 'content-type': 'application/json' }); rs.end(JSON.stringify(obj)); }
