# Publicar o Connect TV em cada plataforma

Um unico codigo (`public/app.html`) gera todos os aplicativos. A gerencia de todos e o painel
`https://tvconnect.com.br/admin`, que mostra a qualidade por cliente e por plataforma.

| Plataforma | Arquivo | Loja | Conta |
|---|---|---|---|
| Android (celular/tablet) | `dist/release/connect-tv-1.1.aab` | Google Play | Play Console (US$ 25, unica vez) |
| Android TV / Google TV | o mesmo `.aab` | Google Play | a mesma; ative "Android TV" em Configuracao avancada > Formatos |
| Fire TV / Fire Stick | `dist/connect-tv-teste.apk` (gerar APK de release) | Amazon Appstore | developer.amazon.com (gratis) |
| Samsung (Tizen) | `dist/tv/tizen/` | Samsung Apps TV | seller.samsungapps.com/tv (gratis; conta de parceiro para publicar no Brasil) |
| LG (webOS) | `dist/tv/br.com.telecomconnect.tv_1.1.0_all.ipk` | LG Content Store | seller.lgappstv.com (gratis) |
| iPhone / iPad | projeto `mobile/ios` | App Store | Apple Developer (US$ 99/ano) + Mac com Xcode |
| Roku | `dist/connect-tv-roku.zip` (de `tv/roku`) | Roku Channel Store | developer.roku.com (gratis) |
| Navegador / PWA | `https://tvconnect.com.br/app` | (sem loja) | - |

Nao coberto: **Apple TV (tvOS)** nao roda aplicativo web; exige um aplicativo nativo.
A **Roku** tem app proprio em BrightScript em `tv/roku` (veja `tv/roku/README.md`).

## Gerar os pacotes
- Android: `cd mobile && npm run build:web && npx cap sync android && cd android && ./gradlew bundleRelease`
- Roku: `cd tv/roku && zip -r ../../dist/connect-tv-roku.zip manifest source components images`
  (no Windows: `Compress-Archive -Path tv\roku\manifest,tv\roku\source,tv\roku\components,tv\roku\images -DestinationPath dist\connect-tv-roku.zip`)
- Smart TVs: `cd tv && npm install && npm run build` (gera `dist/tv/tizen` e `dist/tv/webos`)
- LG: `npx ares-package ../dist/tv/webos -o ../dist/tv`
- Samsung: abra `dist/tv/tizen` no Tizen Studio, crie o certificado Samsung (Certificate Manager)
  e use Build Signed Package. O `.wgt` sem assinatura em `dist/tv` serve so para conferencia.

## Todas as lojas pedem
- Politica de privacidade: `https://tvconnect.com.br/privacidade` (troque o e-mail de contato no arquivo).
- Login de teste para o revisor (um usuario Connect TV valido).
- Icone, capturas de tela (celular 1080x1920; TV 1920x1080) e descricao.
- Declaracao de que voce tem os direitos de distribuir os canais.

## Ficha da loja (texto)
**Nome:** Connect TV
**Descricao curta (80):** Seus canais ao vivo da Connect TV no celular e na TV.
**Descricao completa:**
Assista aos canais da sua assinatura Connect TV onde estiver: no celular, no tablet e na TV.

- Canais ao vivo em alta definicao
- Troca de canal rapida
- Player que se ajusta a sua internet para evitar travamentos
- Favoritos, "continuar assistindo" e sugestoes do que voce mais ve
- Busca por nome ou numero do canal
- Funciona com o controle remoto na TV

Para usar, entre com o usuario e a senha da sua assinatura Connect TV.
Aplicativo exclusivo para assinantes Connect Telecom.

**Categoria:** Entretenimento · **Classificacao:** preencher o questionario (TV ao vivo).

## Limites conhecidos
- Testado em navegador simulando Samsung e LG (teclas do controle, login, video). Nao testado em TV fisica.
- TVs anteriores a 2022 tem navegador antigo: o JavaScript e convertido no build, mas o visual
  (CSS) pode precisar de ajustes. Teste num aparelho antigo antes de enviar para a loja.

## Pagina de downloads (tvconnect.com.br/downloads)
Coloque os pacotes na pasta `download/` do servidor (`/www/wwwroot/tvconnect/download`), pelo
Gerenciador de Arquivos do aaPanel. A pagina mostra so o que existir la (veja `download/LEIA-ME.md`):
`connect-tv.apk` (Android, Android TV, Fire Stick), `connect-tv-lg.ipk` (LG), `connect-tv-samsung.wgt` (Samsung).
O endereco curto `tvconnect.com.br/apk` serve para digitar no app Downloader da TV.
O site tambem e um PWA: no celular e no computador aparece "Instalar app" (manifest + service worker).
