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

## iOS (somente Mac com Xcode)
```bash
npm install && npm run ios
```
No Xcode: escolha o Team da conta Apple Developer, Product > Archive -> App Store Connect.

## Antes de enviar para as lojas
- Servidor no ar em https://apptv.telecomconnect.com.br (ver ../deploy)
- Politica de privacidade (URL publica) e e-mail de suporte
- Contas: Google Play Console (taxa unica) e Apple Developer (anual)
- Login real do assinante (hoje a tela de login e so layout)
