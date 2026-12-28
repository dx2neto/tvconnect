// Liga o app ao Fire TV com Vega OS. Roda antes do app: identifica o aparelho e trata as teclas Voltar e Play/Pause.
(function () {
  var ua = navigator.userAgent + (/\bAFT/.test(navigator.userAgent) ? '' : ' AFT') + ' VegaOS ConnectTV/' + window.VEGA_VERSAO;
  Object.defineProperty(navigator, 'userAgent', { configurable: true, get: function () { return ua } });

  var caixa = null, volta = null;
  function sair() { if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage('sair') }
  function fechar() { caixa.remove(); caixa = null; if (volta && document.contains(volta)) volta.focus({ preventScroll: true }) }
  function perguntar() {
    volta = document.activeElement;
    caixa = document.createElement('div');
    caixa.style.cssText = 'position:fixed;inset:0;z-index:99;background:rgba(0,0,0,.8);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3vh';
    caixa.innerHTML = '<h2 style="font-size:4.5vh">Sair do Connect TV?</h2><div style="display:flex;gap:2vw"><button class="btn" style="width:22vw">Continuar</button><button class="btn" style="width:22vw">Sair</button></div>';
    document.body.appendChild(caixa);
    var b = caixa.querySelectorAll('button');
    b[0].onclick = fechar; b[1].onclick = sair;
    b[0].focus();
  }

  // a mesma tecla pode chegar pelo teclado e pelo controle de midia do sistema: vale so a primeira
  var ultima = 0, repetida = function () { var a = Date.now(), r = a - ultima < 400; if (!r) ultima = a; return r };

  addEventListener('keydown', function (e) {
    var parar = function () { e.preventDefault(); e.stopImmediatePropagation() };
    var voltar = e.key === 'GoBack' || e.key === 'Escape' || e.keyCode === 27;
    if (caixa) {
      var b = caixa.querySelectorAll('button');
      parar();
      if (voltar) fechar();
      else if (e.key === 'ArrowLeft') b[0].focus();
      else if (e.key === 'ArrowRight') b[1].focus();
      else if (e.key === 'Enter' && !e.repeat) document.activeElement.click();
      return;
    }
    if (voltar) { parar(); if (!e.repeat && !goBack()) perguntar(); return }
    if (/^MediaPlayPause$/.test(e.key) && (e.repeat || repetida())) parar();
  }, true);

  // botao de midia do sistema e voz (Alexa): play e pause
  addEventListener('load', function () {
    if (!navigator.mediaSession) return;
    ['play', 'pause'].forEach(function (acao) {
      try {
        navigator.mediaSession.setActionHandler(acao, function () {
          var v = document.getElementById('v');
          if (document.getElementById('play').classList.contains('on') && (acao === 'play') === v.paused && !repetida()) togglePlay();
        });
      } catch (e) {}
    });
  });
})();
