# Publicar o Connect TV em cada plataforma

Um unico codigo (`public/app.html`) gera todos os aplicativos. A gerencia de todos e o painel
`https://tvconnect.com.br/admin`, que mostra a qualidade por cliente e por plataforma.

| Plataforma | Arquivo | Loja | Conta |
|---|---|---|---|
| Android (celular/tablet) | `dist/release/connect-tv-1.8.aab` | Google Play | Play Console (US$ 25, unica vez) |
| Android TV / Google TV | o mesmo `.aab` | Google Play | a mesma; ative "Android TV" em Configuracao avancada > Formatos |
| Fire TV / Fire Stick com Fire OS | `dist/release/connect-tv-1.8.apk` | Amazon Appstore | developer.amazon.com (gratis) |
| Fire TV Stick com Vega OS (HD 2026, 4K 2026, 4K Select) | `tv/vega/build/armv7-release/connecttv_armv7.vpkg` (ver `tv/vega/README.md`) | Amazon Appstore | a mesma |
| Samsung (Tizen) | `dist/tv/tizen/` | Samsung Apps TV | seller.samsungapps.com/tv (gratis; conta de parceiro para publicar no Brasil) |
| LG (webOS) | `dist/tv/br.com.telecomconnect.tv_1.5.0_all.ipk` | LG Content Store | seller.lgappstv.com (gratis) |
| iPhone / iPad | projeto `mobile/ios` | App Store | Apple Developer (US$ 99/ano) + Mac com Xcode |
| Roku | `dist/connect-tv-roku.zip` (de `tv/roku`) | Roku Channel Store | developer.roku.com (gratis) |
| Navegador / PWA | `https://tvconnect.com.br/app` | (sem loja) | - |

Nao coberto: **Apple TV (tvOS)** nao roda aplicativo web; exige um aplicativo nativo.
A **Roku** tem app proprio em BrightScript em `tv/roku` (veja `tv/roku/README.md`).

## Android: assinatura e requisitos da Play
- O build Android mira o **Android 16 (API 36)**: a Play exige isso de apps de celular desde 31/08/2026
  (apps so de TV aceitam API 34). Sobe `versionCode` em `mobile/android/app/build.gradle` a cada envio.
- A chave de envio (upload key) fica **fora do repositorio**, na pasta `ConnectTV-chave-assinatura`
  (`upload.jks` + `keystore.properties` com a senha). Copie `keystore.properties` para `mobile/android/`
  antes do `bundleRelease` (o arquivo e ignorado pelo git). Faca backup da pasta em dois lugares.
- Use o **Play App Signing** (padrao): o Google guarda a chave final; se a chave de envio se perder,
  pede-se a troca no Play Console.
- O mesmo `.aab` serve celular, Android TV/Google TV e TV box. Para aparecer na TV, ative o formato
  Android TV no Play Console e envie capturas 1920x1080 e o banner 1280x720; a Google faz uma revisao
  extra de qualidade para TV (navegacao so com controle, sem exigir toque).
- Conta pessoal nova na Play: teste fechado com pelo menos 12 testadores por 14 dias antes de produção.

## Fire TV: requisitos da Amazon
- Enviar a **1.8 ou mais nova** (pausa com o HDMI desligado, tela acesa enquanto toca, nada toca fora da tela):
  sao criterios de teste da Amazon.
- A Amazon troca a nossa assinatura pela dela. Quem instalou o APK direto precisa desinstalar antes de instalar pela loja.
- No console, marcar so os aparelhos Fire TV (nao os tablets Fire). Login de teste e obrigatorio: sem ele o app e reprovado.
- Imagens: `docs/amazon/` (icone 1280x720, fundo 1920x1080, icones 512 e 114). Minimo de 3 capturas 1920x1080.
- No painel /admin, aba Aplicativos, o link de atualizacao do Fire TV deve apontar para a pagina do app na Amazon, nao para o APK.

## Gerar os pacotes
- Android: `cd mobile && npm run build:web && npx cap sync android && cd android && ./gradlew bundleRelease -PminSdk=24` (Play, Android 7+) e `./gradlew assembleRelease` (APK direto, Android 6+)
- Roku: `cd tv/roku && zip -r ../../dist/connect-tv-roku.zip manifest source components images`
  (no Windows: `Compress-Archive -Path tv\roku\manifest,tv\roku\source,tv\roku\components,tv\roku\images -DestinationPath dist\connect-tv-roku.zip`)
- Smart TVs: `cd tv && npm install && npm run build` (gera `dist/tv/tizen` e `dist/tv/webos`)
- LG: `npx -p @webos-tools/cli ares-package ../dist/tv/webos -o ../dist/tv` (passo a passo da loja em `docs/lg/LEIA-ME.md`)
- Samsung: abra `dist/tv/tizen` no Tizen Studio, crie o certificado Samsung (Certificate Manager)
  e use Build Signed Package. O `.wgt` sem assinatura em `dist/tv` serve so para conferencia.

## Todas as lojas pedem
- Politica de privacidade: `https://tvconnect.com.br/privacidade` (contato: contato@telecomconnect.com.br).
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
- TVs anteriores a 2022 tem navegador antigo: o build converte o JavaScript e o CSS (`tv/tv.css`, `tv/compat.js`).
  Telas conferidas no Chromium 68, 79 e 87 (webOS 5, 6 e 22). O Chromium 53 (webOS 4, 2018-2019) nao foi testado.

## Pagina de downloads (tvconnect.com.br/downloads)
Coloque os pacotes na pasta `download/` do servidor (`/www/wwwroot/tvconnect/download`), pelo
Gerenciador de Arquivos do aaPanel. A pagina mostra so o que existir la (veja `download/LEIA-ME.md`):
`connect-tv.apk` (Android, Android TV, Fire Stick), `connect-tv-lg.ipk` (LG), `connect-tv-samsung.wgt` (Samsung).
O endereco curto `tvconnect.com.br/apk` serve para digitar no app Downloader da TV.
O site tambem e um PWA: no celular e no computador aparece "Instalar app" (manifest + service worker).

## Gerenciar os aplicativos (painel /admin, aba "Aplicativos")
Versao minima (obriga a atualizar), versao mais nova (sugere), manutencao, canais ocultos e contato do suporte.
Vale para os apps feitos de `public/app.html`; Roku e Apple TV sao nativos e ainda nao leem `/api/config`.
O controle de versao hoje so tem efeito no Android 1.4 ou mais novo, que informa a versao no user agent (`ConnectTV/1.4`).
Os ajustes ficam em `data/apps.json`. Se o servidor cair, ninguem e bloqueado.
