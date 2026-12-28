/* So no pacote da Samsung: exigencias da loja que nao valem para as outras plataformas.
   https://developer.samsung.com/smarttv/develop/development-checklist/mandatory-features.html */
(function () {
  var v = document.getElementById('v'), box = null;

  /* 1. O protetor de tela nao pode aparecer durante o video, e deve voltar quando ele para */
  function screenSaver(on) {
    try {
      var c = webapis.appcommon, s = c.AppCommonScreenSaverState;
      c.setScreenSaver(on ? s.SCREEN_SAVER_ON : s.SCREEN_SAVER_OFF, function () {}, function () {});
    } catch (e) {}
  }
  v.addEventListener('playing', function () { screenSaver(false); });
  ['pause', 'ended', 'emptied', 'error'].forEach(function (n) { v.addEventListener(n, function () { screenSaver(true); }); });

  /* 2. Sem rede: aviso na tela, em qualquer parte do app. Some sozinho quando a rede volta */
  function netPopup(show) {
    if (!box) {
      box = document.createElement('div');
      box.id = 'netbox';
      box.setAttribute('role', 'alert');
      box.style.cssText = 'position:fixed;left:50%;bottom:64px;-webkit-transform:translateX(-50%);transform:translateX(-50%);z-index:99;' +
        'max-width:80%;padding:22px 34px;border-radius:18px;background:#0c1736;border:2px solid #3bb1ff;color:#f3f6ff;font-size:24px;line-height:1.4;text-align:center';
      box.textContent = 'Sem internet. Verifique o cabo ou o Wi-Fi da TV.';
      document.body.appendChild(box);
    }
    box.style.display = show ? 'block' : 'none';
  }
  var offline = false;
  function net(on) {
    if (offline === !on) return;
    offline = !on; netPopup(offline);
  }
  addEventListener('offline', function () { net(false); });
  addEventListener('online', function () { net(true); });
  /* o aviso da propria TV e mais confiavel que o do navegador (cabo ligado, mas sem gateway) */
  try {
    var N = webapis.network, S = N.NetworkState;
    N.addNetworkStateChangeListener(function (x) {
      /* cabo solto nao conta: a TV pode estar no Wi-Fi */
      if (x === S.GATEWAY_DISCONNECTED || x === S.INTERNET_DISCONNECTED) net(false);
      else if (x === S.GATEWAY_CONNECTED || x === S.INTERNET_CONNECTED) net(true);
    });
  } catch (e) {}
  if (navigator.onLine === false) net(false);

  /* 3. Multitarefa: ao sair para outro app o video para (inclusive radio); app.html retoma o video ao voltar */
  var resume = false;
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) { resume = !v.paused; v.pause(); }
    else if (resume && document.getElementById('play').classList.contains('on')) { var p = v.play(); if (p) p.catch(function () {}); }
  });

  /* 4. Teclado virtual da Samsung: "Concluir" (65376) leva ao proximo passo e "Cancelar" (65385, tambem o Voltar com o
     teclado aberto) so fecha o teclado, sem contar como Voltar do app.
     https://developer.samsung.com/smarttv/develop/guides/user-interaction/keyboardime.html */
  var $ = function (id) { return document.getElementById(id); }, user = $('lu'), pass = $('lp'), search = $('sq');
  addEventListener('keydown', function (e) {
    if (e.keyCode === 65385) { e.stopImmediatePropagation(); return; }
    if (e.keyCode !== 65376) return;
    e.stopImmediatePropagation();
    if (e.target === user) { if (user.value.trim()) pass.focus(); }
    else if (e.target === pass) { pass.blur(); $('lbtn').focus(); if (pass.value) $('lbtn').click(); }
    else if (e.target === search) { var c = document.querySelector('#sres .card'); if (c) { search.blur(); c.focus(); } }
  }, true);
  /* algumas TVs enviam o formulario ao concluir o usuario: vai para a senha em vez de mostrar erro */
  addEventListener('submit', function (e) {
    if (user.value.trim() && !pass.value && document.activeElement === user) { e.preventDefault(); e.stopImmediatePropagation(); pass.focus(); }
  }, true);
})();
