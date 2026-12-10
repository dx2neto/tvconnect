// Service worker do Connect TV (PWA).
// - Paginas (/, /app, /downloads): rede primeiro; sem internet, usa a copia guardada.
// - Arquivos fixos (/assets, /vendor): responde do cache e atualiza por tras.
// - Video, API, downloads e painel NUNCA passam pelo cache.
// Ao mudar a lista abaixo ou a estrategia, troque a versao para limpar o cache antigo.
const VERSION = 'ctv-v2';
const PAGES = ['/', '/app', '/downloads', '/privacidade'];
const STATIC = ['/vendor/hls.min.js', '/assets/logo.png', '/assets/icon.png', '/assets/pwa-192.png', '/assets/pwa-512.png'];
const SKIP = /^\/(api|download|s|admin|health|playlist\.m3u|sw\.js)(\/|$)/;

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => Promise.all([...PAGES, ...STATIC].map(u =>
    fetch(u, { cache: 'no-cache' }).then(r => r.ok && c.put(u, r)).catch(() => {})))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

const OFFLINE = '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
  '<title>Connect TV</title><body style="margin:0;min-height:100vh;display:grid;place-items:center;background:#050b1f;color:#f3f6ff;font-family:system-ui,sans-serif;text-align:center;padding:24px">' +
  '<div><h1 style="font-size:22px">Sem conexão com a internet</h1><p style="color:#8fa0cf">Verifique o Wi-Fi ou os dados móveis e tente de novo.</p>' +
  '<button onclick="location.reload()" style="margin-top:12px;padding:12px 22px;border:0;border-radius:12px;background:#0091ff;color:#fff;font-weight:700;font-size:16px">Tentar de novo</button></div>';

self.addEventListener('fetch', e => {
  const rq = e.request;
  if (rq.method !== 'GET') return;
  const u = new URL(rq.url);
  if (u.origin !== location.origin || SKIP.test(u.pathname)) return;   // streams e API vao direto para a rede

  if (rq.mode === 'navigate') {
    const key = u.pathname.replace(/\/index\.html$/, '/');
    e.respondWith(fetch(rq).then(r => {
      if (r.ok && PAGES.includes(key)) { const cp = r.clone(); caches.open(VERSION).then(c => c.put(key, cp)); }
      return r;
    }).catch(() => caches.match(key).then(r => r || new Response(OFFLINE, { headers: { 'content-type': 'text/html; charset=utf-8' } }))));
    return;
  }
  if (/^\/(assets|vendor)\//.test(u.pathname) || u.pathname === '/manifest.webmanifest') {
    e.respondWith(caches.open(VERSION).then(c => c.match(rq).then(hit => {
      const net = fetch(rq).then(r => { if (r.ok) c.put(rq, r.clone()); return r; }).catch(() => hit);
      if (hit) { e.waitUntil(net); return hit; }
      return net;
    })));
  }
});
