// Monta www/ a partir de ../public (app.html vira index.html) e define o endereco da API.
const fs = require('fs'), path = require('path');
const SRC = path.join(__dirname, '..', 'public'), OUT = path.join(__dirname, 'www');
const API = process.env.API_BASE || 'https://apptv.telecomconnect.com.br';
fs.rmSync(OUT, { recursive: true, force: true }); fs.mkdirSync(OUT, { recursive: true });
fs.cpSync(path.join(SRC, 'vendor'), path.join(OUT, 'vendor'), { recursive: true });
fs.cpSync(path.join(SRC, 'assets'), path.join(OUT, 'assets'), { recursive: true });
let html = fs.readFileSync(path.join(SRC, 'app.html'), 'utf8');
html = html.replace('<script src="vendor/hls.min.js">', `<script>window.CONNECT_API=${JSON.stringify(API)};</script>\n<script src="vendor/hls.min.js">`);
fs.writeFileSync(path.join(OUT, 'index.html'), html);
console.log('www/ pronto, API =', API);
