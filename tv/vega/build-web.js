// Monta assets/ (o app que roda dentro do WebView) a partir de ../../public, com o mesmo visual de TV dos pacotes LG/Samsung.
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const RAIZ = path.join(__dirname, '..', '..'), SRC = path.join(RAIZ, 'public'), OUT = path.join(__dirname, 'assets');
const SERVER = process.env.CONNECT_SERVER || 'https://tvconnect.com.br';
const versao = fs.readFileSync(path.join(__dirname, 'manifest.toml'), 'utf8').match(/^version = "(\d+\.\d+)/m)[1];
const troca = (s, de, para) => { if (!s.includes(de)) throw new Error('app.html mudou, nao achei: ' + de); return s.replace(de, () => para) };

for (const d of ['vendor', 'assets', 'raw']) fs.rmSync(path.join(OUT, d), { recursive: true, force: true });
fs.cpSync(path.join(SRC, 'vendor'), path.join(OUT, 'vendor'), { recursive: true });
fs.cpSync(path.join(SRC, 'assets'), path.join(OUT, 'assets'), { recursive: true, filter: f => !/^(pwa|apple)/.test(path.basename(f)) });

let html = require(path.join(RAIZ, 'embutir-politica'))(fs.readFileSync(path.join(SRC, 'app.html'), 'utf8'));
html = html.replace(/<link rel="manifest"[^\n]*\n/, '').replace(/<script[^>]*src="[^"]*pwa\.js"[^>]*><\/script>/, '');
// tv.css foi desenhado para 1920x1080 pontos; se o WebView usar 960x540, vale o tamanho normal do app
html = troca(html, '</style>', '@media (min-width:1500px){' + fs.readFileSync(path.join(__dirname, '..', 'tv.css'), 'utf8') + '}</style>');
html = troca(html, '<body>', '<body>\n<script>window.CONNECT_TELEMETRY=' + JSON.stringify(SERVER) + ';window.VEGA_VERSAO=' + JSON.stringify(versao) + ';</script>\n<script>'
  + fs.readFileSync(path.join(__dirname, 'web', 'ponte.js'), 'utf8') + '</script>');
fs.writeFileSync(path.join(OUT, 'index.html'), html);

// Tela de abertura: a mesma imagem da LG, no formato que o Vega pede
const tmp = path.join(OUT, 'raw');
fs.mkdirSync(path.join(tmp, '_loop'), { recursive: true });
fs.copyFileSync(path.join(__dirname, '..', 'webos', 'splash.png'), path.join(tmp, '_loop', 'loop00000.png'));
fs.writeFileSync(path.join(tmp, 'desc.txt'), '1920 1080 1\nc 0 0 _loop\n');
execFileSync('zip', ['-q', '-0', 'SplashScreenImages.zip', '_loop/loop00000.png', 'desc.txt'], { cwd: tmp });
fs.rmSync(path.join(tmp, '_loop'), { recursive: true }); fs.rmSync(path.join(tmp, 'desc.txt'));
console.log('assets/ pronto, versao', versao);
