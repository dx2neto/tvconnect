# Connect TV para Fire TV com Vega OS

Os Fire TV Stick HD 2026, 4K 2026 e 4K Select não rodam APK. Este pacote (`.vpkg`) embute o mesmo app de `public/app.html` num WebView.

- `build-web.js` monta `assets/` a partir de `public/` e `tv/tv.css`. Não edite `assets/index.html`.
- `web/ponte.js` identifica o aparelho (`firetv`) e trata Voltar, Play/Pause e a pergunta de saída.
- `src/App.tsx` é o WebView; só abre o que está no pacote.

## Gerar
Precisa do Vega SDK 2.0 (Mac ou Ubuntu), do Node 20+ e do comando `zip`.

```
npm ci
npm test
npm run build:app
```
Envie à Amazon `build/armv7-release/connecttv_armv7.vpkg`. Antes de cada envio, aumente `build-number` (e `version`, igual à do Android) em `manifest.toml`.

Testado só no Chromium, com servidor simulado; ainda não testado num Fire TV com Vega OS.
