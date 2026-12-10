// Registra o service worker e controla o botao "Instalar app" (elementos com data-install).
(function () {
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    addEventListener('load', function () { navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(function () {}); });
  }
  var deferred = null;
  var ua = navigator.userAgent;
  var standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  var ios = /iphone|ipad|ipod/i.test(ua) || (/macintosh/i.test(ua) && navigator.maxTouchPoints > 1);
  function btns() { return document.querySelectorAll('[data-install]'); }
  function show(on) { btns().forEach(function (b) { b.hidden = !on; }); }
  addEventListener('beforeinstallprompt', function (e) { e.preventDefault(); deferred = e; show(true); });
  addEventListener('appinstalled', function () { deferred = null; show(false); });
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-install]');
    if (!b) return;
    e.preventDefault();
    if (deferred) { deferred.prompt(); deferred.userChoice.finally(function () { deferred = null; show(false); }); }
    else if (ios) { var t = document.getElementById('ios-tip'); if (t) { t.hidden = false; t.scrollIntoView({ behavior: 'smooth', block: 'center' }); } }
    else location.href = '/downloads#pwa';
  });
  // no iPhone nao existe prompt automatico: o botao abre a dica de "Adicionar a Tela de Inicio"
  document.addEventListener('DOMContentLoaded', function () { if (ios && !standalone) show(true); });
  window.CTV_PWA = { standalone: standalone, ios: ios };
})();
