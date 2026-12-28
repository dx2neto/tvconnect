# Apps Google Play e App Store (Capacitor)

Mesmo app (`../public/app.html`), empacotado para Android e iOS.
`appId` atual: `br.com.telecomconnect.tv` (em `capacitor.config.json`).
**O appId nao pode mudar depois de publicado**: confirme antes de enviar.

## Android (Windows, Mac ou Linux)
Requer Android Studio.
```bash
npm install
npm run android        # gera www/, sincroniza e abre o Android Studio
```
No Android Studio: Build > Generate Signed Bundle (AAB) -> envie ao Google Play Console.
Guarde o arquivo de chave (keystore) e a senha: sem eles nao ha como atualizar o app.

## iOS: iPhone e iPad (somente Mac com Xcode 16+ e CocoaPods)
```bash
npm install && npm run ios      # gera www/, pod install e abre o Xcode
```
No Xcode (workspace `ios/App/App.xcworkspace`): target App > Signing & Capabilities > Team da
conta Apple Developer. Destino "Any iOS Device (arm64)" > Product > Archive > Distribute App >
App Store Connect > Upload.

Já preparado para a App Store: versão 1.2 (build 3, igual ao Android), iOS 15+, iPhone e iPad,
`PrivacyInfo.xcprivacy` (sem rastreamento; só dados de desempenho do player), declaração de
criptografia isenta (sem pergunta no envio), som do vídeo com o iPhone no silencioso,
AirPlay/Picture in Picture e tela de abertura com a marca. A cada novo envio, suba
`CURRENT_PROJECT_VERSION` no projeto.

O app da **Apple TV** é nativo e fica em `../tv/appletv` (mesmo bundle ID: um só app na loja).

## Antes de enviar para as lojas
- Servidor no ar em https://tvconnect.com.br (ver ../deploy)
- Politica de privacidade (URL publica) e e-mail de suporte
- Contas: Google Play Console (taxa unica) e Apple Developer (anual)
- Login real do assinante (hoje a tela de login e so layout)
