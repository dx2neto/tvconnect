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

const CFG = JSON.parse(fs.readFileSync(process.env.CONFIG_PATH || path.join(__dirname, 'config.json'), 'utf8'));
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

// ---- Servidor ------------------------------------------------------------
http.createServer(async (rq, rs) => {
  try {
    const u = new URL(rq.url, PUBLIC);
    const parts = u.pathname.split('/').filter(Boolean);
    const org = rq.headers.origin;
    if (org && ALLOWED_ORIGINS.includes(org)) {
      rs.setHeader('access-control-allow-origin', org); rs.setHeader('vary', 'Origin');
      rs.setHeader('access-control-allow-headers', 'content-type,authorization'); rs.setHeader('access-control-allow-methods', 'GET,POST,OPTIONS');
      if (rq.method === 'OPTIONS') { rs.writeHead(204); return rs.end(); }
    }

    if (u.pathname === '/health') return send(rs, 200, { ok: true, subscribers: Object.keys(CFG.subscribers).length });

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
    // painel admin (protegido por senha fora do localhost)
    if (u.pathname === '/' || u.pathname === '/admin') {
      if (!adminOk(rq)) {
        const msg = ADMIN_PASS ? 'Autenticacao necessaria' : 'Defina ADMIN_PASSWORD para liberar o painel';
        rs.writeHead(ADMIN_PASS ? 401 : 403, { 'www-authenticate': 'Basic realm="Connect TV Admin"', 'content-type': 'text/plain; charset=utf-8' });
        return rs.end(msg);
      }
      const html = fs.readFileSync(path.join(__dirname, 'public', 'index.html'), 'utf8');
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
    send(rs, e.code === 404 ? 404 : 502, { error: String(e.message || e) });
  }
}).listen(PORT, () => console.log(`Connect TV playlist server em ${PUBLIC} (porta ${PORT})`));

function send(rs, code, obj) { rs.writeHead(code, { 'content-type': 'application/json' }); rs.end(JSON.stringify(obj)); }
