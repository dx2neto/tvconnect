// Pagina de downloads, PWA (manifest + service worker) e entrega dos pacotes dos apps.
// Os pacotes NAO ficam no git: coloque-os na pasta download/ do servidor
// (ex.: download/connect-tv.apk, download/connect-tv-lg.ipk, download/connect-tv-samsung.wgt).
// A pagina /downloads mostra so o que existir nessa pasta.
'use strict';
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const ROOT = __dirname;
const PUB = path.join(ROOT, 'public');
const DL_DIR = process.env.DOWNLOAD_DIR || path.join(ROOT, 'download');
const FILE_OK = /^[\w][\w.-]*\.(apk|ipk|wgt|tpk|zip)$/i;
const TYPES = {
  apk: 'application/vnd.android.package-archive', ipk: 'application/octet-stream', wgt: 'application/widget',
  tpk: 'application/octet-stream', zip: 'application/zip',
};
// em qual cartao da pagina cada pacote aparece
function platformOf(name) {
  const ext = path.extname(name).slice(1).toLowerCase();
  if (ext === 'apk') return 'android';
  if (ext === 'ipk') return 'lg';
  if (ext === 'zip' && /roku/i.test(name)) return 'roku';
  if (ext === 'wgt' || ext === 'tpk' || (ext === 'zip' && /tizen|samsung/i.test(name))) return 'samsung';
  return 'outros';
}

// ---- pacotes gerados direto do codigo do repositorio (nao precisam ser enviados) ----
// Roku: o zip de sideload e so a pasta tv/roku compactada, com o manifest na raiz.
// Se existir um arquivo com o mesmo nome em download/, ele tem prioridade.
const BUILT = {
  'connect-tv-roku.zip': { dir: path.join(ROOT, 'tv', 'roku'), include: ['manifest', 'source', 'components', 'images'] },
};
const CRC_T = (() => { const t = new Int32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c; } return t; })();
function crc32(buf) { if (zlib.crc32) return zlib.crc32(buf) >>> 0; let c = -1; for (let i = 0; i < buf.length; i++) c = CRC_T[(c ^ buf[i]) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; }
function walk(base, rel, out) {
  const fp = path.join(base, rel);
  if (!fs.existsSync(fp)) return out;
  if (fs.statSync(fp).isDirectory()) fs.readdirSync(fp).sort().forEach(n => walk(base, path.posix.join(rel, n), out));
  else out.push(rel);
  return out;
}
// zip simples (deflate), sem dependencias
function makeZip(base, files) {
  const parts = [], central = []; let off = 0;
  for (const rel of files) {
    const raw = fs.readFileSync(path.join(base, rel)), def = zlib.deflateRawSync(raw, { level: 9 });
    const useDef = def.length < raw.length, data = useDef ? def : raw, name = Buffer.from(rel), crc = crc32(raw);
    const h = Buffer.alloc(30); h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(useDef ? 8 : 0, 8);
    h.writeUInt16LE(0x21, 12); h.writeUInt32LE(crc, 14); h.writeUInt32LE(data.length, 18); h.writeUInt32LE(raw.length, 22); h.writeUInt16LE(name.length, 26);
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(useDef ? 8 : 0, 10);
    c.writeUInt16LE(0x21, 14); c.writeUInt32LE(crc, 16); c.writeUInt32LE(data.length, 20); c.writeUInt32LE(raw.length, 24); c.writeUInt16LE(name.length, 28); c.writeUInt32LE(off, 42);
    parts.push(h, name, data); central.push(c, name); off += 30 + name.length + data.length;
  }
  const cd = Buffer.concat(central), e = Buffer.alloc(22);
  e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(files.length, 8); e.writeUInt16LE(files.length, 10); e.writeUInt32LE(cd.length, 12); e.writeUInt32LE(off, 16);
  return Buffer.concat([...parts, cd, e]);
}
const builtCache = new Map();
function built(name) {
  const b = BUILT[name]; if (!b || !fs.existsSync(path.join(b.dir, 'manifest'))) return null;
  const files = b.include.flatMap(i => walk(b.dir, i, []));
  const mtime = Math.max(...files.map(f => fs.statSync(path.join(b.dir, f)).mtimeMs));
  let c = builtCache.get(name);
  if (!c || c.mtime !== mtime) { c = { mtime, buf: makeZip(b.dir, files) }; builtCache.set(name, c); }
  return c;
}

function listDownloads() {
  let names = [];
  try { names = fs.readdirSync(DL_DIR); } catch {}
  const gen = Object.keys(BUILT).filter(n => !names.includes(n)).map(n => {
    const c = built(n);
    return c && { file: n, url: '/download/' + n, size: c.buf.length, updated: new Date(c.mtime).toISOString(), platform: platformOf(n) };
  }).filter(Boolean);
  return gen.concat(names.filter(n => FILE_OK.test(n)).map(n => {
    const st = fs.statSync(path.join(DL_DIR, n));
    return st.isFile() ? { file: n, url: '/download/' + encodeURIComponent(n), size: st.size, updated: st.mtime.toISOString(), platform: platformOf(n) } : null;
  }).filter(Boolean)).sort((a, b) => a.file.localeCompare(b.file));
}

function sendText(rq, rs, fp, type, cache, extra = {}) {
  const body = fs.readFileSync(fp);
  rs.writeHead(200, { 'content-type': type, 'cache-control': cache, 'content-length': body.length, ...extra });
  rs.end(rq.method === 'HEAD' ? undefined : body);
}

// devolve true se tratou a requisicao
function handle(rq, rs, u) {
  const p = u.pathname;
  if (p === '/downloads' || p === '/downloads/') {
    sendText(rq, rs, path.join(PUB, 'downloads.html'), 'text/html; charset=utf-8', 'no-cache'); return true;
  }
  if (p === '/manifest.webmanifest') {
    sendText(rq, rs, path.join(PUB, 'manifest.webmanifest'), 'application/manifest+json; charset=utf-8', 'public, max-age=3600'); return true;
  }
  // o service worker precisa ser sempre revalidado, senao atualizacoes do site demoram a chegar
  if (p === '/sw.js') {
    sendText(rq, rs, path.join(PUB, 'sw.js'), 'application/javascript; charset=utf-8', 'no-cache', { 'service-worker-allowed': '/' }); return true;
  }
  // endereco curto para digitar no Downloader (Fire Stick / Android TV)
  if (p === '/apk' || p === '/apk/') {
    const apks = listDownloads().filter(f => f.platform === 'android');
    const f = apks.find(x => x.file === 'connect-tv.apk') || apks[0];
    if (!f) { rs.writeHead(302, { location: '/downloads#android' }); rs.end(); return true; }
    rs.writeHead(302, { location: f.url, 'cache-control': 'no-cache' }); rs.end(); return true;
  }
  if (p === '/api/downloads') {
    const body = JSON.stringify({ files: listDownloads() });
    rs.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-cache' });
    rs.end(body); return true;
  }
  if (p.startsWith('/download/')) {
    const name = decodeURIComponent(p.slice('/download/'.length));
    const fp = path.join(DL_DIR, name);
    if (BUILT[name] && !fs.existsSync(fp)) {
      const c = built(name);
      if (c) {
        rs.writeHead(200, { 'content-type': 'application/zip', 'content-length': c.buf.length, 'content-disposition': `attachment; filename="${name}"`, 'cache-control': 'no-cache' });
        rs.end(rq.method === 'HEAD' ? undefined : c.buf); return true;
      }
    }
    if (!FILE_OK.test(name) || path.dirname(fp) !== DL_DIR || !fs.existsSync(fp) || !fs.statSync(fp).isFile()) {
      rs.writeHead(404, { 'content-type': 'application/json' }); rs.end(JSON.stringify({ error: 'arquivo nao publicado' })); return true;
    }
    const st = fs.statSync(fp);
    rs.writeHead(200, {
      'content-type': TYPES[path.extname(name).slice(1).toLowerCase()] || 'application/octet-stream',
      'content-length': st.size, 'content-disposition': `attachment; filename="${name}"`, 'cache-control': 'no-cache',
    });
    if (rq.method === 'HEAD') { rs.end(); return true; }
    fs.createReadStream(fp).pipe(rs); return true;
  }
  return false;
}

module.exports = { handle, listDownloads, DL_DIR };
