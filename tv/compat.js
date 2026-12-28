// Navegador de TV antiga (antes do Chromium 84) ignora "gap" em flex: marca o body para o tv.css usar margens
(function () {
  var d = document.createElement('div'), i;
  d.style.cssText = 'display:flex;flex-direction:column;row-gap:1px;position:absolute;visibility:hidden';
  for (i = 0; i < 2; i++) d.appendChild(document.createElement('div'));
  document.body.appendChild(d);
  if (d.scrollHeight !== 1) document.body.classList.add('nogap');
  document.body.removeChild(d);
})();
