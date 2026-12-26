// Coloca o texto de public/privacidade.html dentro do app: as lojas exigem a politica no app, e na TV nao ha navegador.
const fs = require('fs'), path = require('path');
module.exports = html => {
  const src = fs.readFileSync(path.join(__dirname, 'public', 'privacidade.html'), 'utf8');
  const main = (src.match(/<main>([\s\S]*?)<\/main>/) || [])[1], alvo = '<div class="sbody" id="ptext"></div>';
  if (!main || !html.includes(alvo)) throw new Error('politica de privacidade: texto ou lugar nao encontrado');
  return html.replace(alvo, () => `<div class="sbody" id="ptext">${main}</div>`);
};
