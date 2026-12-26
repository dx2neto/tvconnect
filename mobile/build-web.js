// Monta www/ a partir de ../public (app.html vira index.html) e define o endereco da API.
const fs = require('fs'), path = require('path');
const SRC = path.join(__dirname, '..', 'public'), OUT = path.join(__dirname, 'www');
fs.rmSync(OUT, { recursive: true, force: true }); fs.mkdirSync(OUT, { recursive: true });
fs.cpSync(path.join(SRC, 'vendor'), path.join(OUT, 'vendor'), { recursive: true });
fs.cpSync(path.join(SRC, 'assets'), path.join(OUT, 'assets'), { recursive: true });
const html = require('../embutir-politica')(fs.readFileSync(path.join(SRC, 'app.html'), 'utf8'));
fs.writeFileSync(path.join(OUT, 'index.html'), html);
console.log('www/ pronto');
