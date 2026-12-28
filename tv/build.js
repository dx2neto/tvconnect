// Gera os pacotes de Smart TV a partir de ../public/app.html
//   dist/tv/tizen  -> Samsung (assinar e empacotar no Tizen Studio; sai tambem um .wgt sem assinatura)
//   dist/tv/webos e dist/tv/webos-720 -> LG 4K e LG Full HD (empacotar cada um com "ares-package")
const fs = require('fs'), path = require('path'), esbuild = require('esbuild');
const SRC = path.join(__dirname, '..', 'public'), DIST = path.join(__dirname, '..', 'dist', 'tv');
const SERVER = process.env.CONNECT_SERVER || 'https://tvconnect.com.br';
let html = require('../embutir-politica')(fs.readFileSync(path.join(SRC, 'app.html'), 'utf8'));
// TVs antigas tem navegador antigo: converte o JavaScript do app para um alvo compativel
html = html.replace(/<script>([\s\S]*?)<\/script>/, (_, js) =>
  `<script>window.CONNECT_TELEMETRY=${JSON.stringify(SERVER)};</script>\n<script>${esbuild.transformSync(js, { target: ['chrome53'], minify: false }).code.replace(/<\/script/g, '<\\/script')}</script>`);
// Tira o que e so do site (PWA) e adapta o visual: esbuild troca o CSS novo por equivalente antigo e tv.css completa o resto
html = html.replace(/<link rel="manifest"[^\n]*\n/, '')
  .replace(/<style>([\s\S]*?)<\/style>/, (_, css) => '<style>' + esbuild.transformSync(
    css.replace(/env\(safe-area-inset-\w+\)/g, '0px') + fs.readFileSync(path.join(__dirname, 'tv.css'), 'utf8'),
    { loader: 'css', target: ['chrome53'] }).code + '</style>')
  .replace('<body>', '<body>\n<script>' + fs.readFileSync(path.join(__dirname, 'compat.js'), 'utf8') + '</script>');
for (const [name, extra] of [['tizen', ['config.xml', 'icon.png', 'samsung.js']], ['webos', ['appinfo.json', 'icon.png', 'largeIcon.png', 'splash.png']]]) {
  const out = path.join(DIST, name);
  fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(out, { recursive: true });
  fs.cpSync(path.join(SRC, 'vendor'), path.join(out, 'vendor'), { recursive: true });
  fs.cpSync(path.join(SRC, 'assets'), path.join(out, 'assets'), { recursive: true, filter: f => !/^(pwa|apple)/.test(path.basename(f)) });
  for (const f of extra) fs.copyFileSync(path.join(__dirname, name, f), path.join(out, f));
  // Samsung: API da TV ($WEBAPIS e resolvido pela propria TV) e os ajustes exigidos pela loja
  const page = name !== 'tizen' ? html : html
    .replace('<script src="vendor/hls.min.js">', () => '<script src="$WEBAPIS/webapis/webapis.js"></script>\n<script src="vendor/hls.min.js">')
    .replace('</body>', () => '<script src="samsung.js"></script>\n</body>');
  if (name === 'tizen' && !/webapis\.js[\s\S]*samsung\.js/.test(page)) throw new Error('app.html mudou: scripts da Samsung nao entraram');
  fs.writeFileSync(path.join(out, 'index.html'), page);
  console.log('ok', out);
}
// LG: TVs Full HD usam pacote proprio, de 1280x720 (o de 1920x1080 so vai para as TVs 4K). Mesmo app, reduzido na mesma proporcao
const HD = path.join(DIST, 'webos-720');
fs.rmSync(HD, { recursive: true, force: true }); fs.cpSync(path.join(DIST, 'webos'), HD, { recursive: true });
const info = JSON.parse(fs.readFileSync(path.join(HD, 'appinfo.json'), 'utf8')); info.resolution = '1280x720';
fs.writeFileSync(path.join(HD, 'appinfo.json'), JSON.stringify(info, null, 2) + '\n');
fs.writeFileSync(path.join(HD, 'index.html'), html.replace('</head>', '<style>html{zoom:.66667}</style>\n</head>'));
console.log('ok', HD);
