// Pagina de downloads, PWA (manifest + service worker) e entrega dos pacotes dos apps.
// Os pacotes NAO ficam no git: coloque-os na pasta download/ do servidor
// (ex.: download/connect-tv.apk, download/connect-tv-lg.ipk, download/connect-tv-samsung.wgt).
// A pagina /downloads mostra so o que existir nessa pasta.
'use strict';
const fs = require('fs');
const path = require('path');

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
  if (ext === 'wgt' || ext === 'tpk' || (ext === 'zip' && /tizen|samsung/i.test(name))) return 'samsung';
  return 'outros';
}

function listDownloads() {
  let names = [];
  try { names = fs.readdirSync(DL_DIR); } catch { return []; }
  return names.filter(n => FILE_OK.test(n)).map(n => {
    const st = fs.statSync(path.join(DL_DIR, n));
    return st.isFile() ? { file: n, url: '/download/' + encodeURIComponent(n), size: st.size, updated: st.mtime.toISOString(), platform: platformOf(n) } : null;
  }).filter(Boolean).sort((a, b) => a.file.localeCompare(b.file));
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
