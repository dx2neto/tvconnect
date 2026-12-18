# Connect TV para Apple TV (tvOS)

App nativo em SwiftUI (a Apple TV não roda app web). Faz o mesmo que a Roku e o app web:
login direto na API Connect TV (`POST /auth`), canais por categoria (`GET /channels?t=`),
sem conteúdo adulto, e player HLS nativo (AVPlayer). Usuário e senha ficam no Keychain da
Apple TV para renovar o token (5h) sozinho; se a senha mudar, o app volta para o login.

Controle (Siri Remote): clique abre o canal; no vídeo, deslizar para cima/baixo troca de canal,
Play/Pause pausa, clique mostra o nome do canal (ou tenta de novo após erro), Menu/Voltar
volta para a lista. "Sair" no topo da lista sai da conta.

- tvOS 17 ou mais novo (Apple TV HD e 4K com sistema atualizado).
- Bundle ID `br.com.telecomconnect.tv`, o mesmo do app de iPhone/iPad: é **um só app na
  App Store** (compra universal). No App Store Connect, adicione a plataforma tvOS ao app
  existente em vez de criar outro.
- Versão 1.2 (build 3), igual ao Android e ao iPhone.
- Ícone em camadas, Top Shelf e logo em `ConnectTV/Assets.xcassets` (gerados a partir de
  `public/assets/logo.png`).

## Compilar e testar (Mac com Xcode 16 ou mais novo)
1. Abra `tv/appletv/ConnectTV.xcodeproj`.
2. Target ConnectTV > Signing & Capabilities: escolha o Team da conta Apple Developer.
3. Escolha o simulador "Apple TV 4K" (ou a Apple TV real pareada) e rode (⌘R).

## Enviar para a App Store
1. Destino "Any tvOS Device (arm64)" > Product > Archive.
2. Organizer > Distribute App > App Store Connect > Upload.
3. No App Store Connect, no app Connect TV: plataforma tvOS > nova versão 1.2, capturas
   1920x1080, e o mesmo login de teste para o revisor usado no iPhone.
