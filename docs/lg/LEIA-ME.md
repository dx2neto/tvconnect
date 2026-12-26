# Connect TV na loja da LG (LG Apps)

Envio em https://seller.lgappstv.com (App Management > App Submission). Fontes: guia da LG
(https://webostv.developer.lge.com/distribute/app-approval-process e `/distribute/app-self-checklist`)
e o passo a passo da Brightcove (tamanhos das imagens). Conferido em 26/12/2026.

## Arquivos do envio
| Campo | O que enviar |
|---|---|
| App ID | `br.com.telecomconnect.tv` (nao pode mudar depois) |
| Plataforma | webOS TV 5.0 (2020) ou mais nova; resolucao 1920x1080 |
| File | `br.com.telecomconnect.tv_1.4.0_all.ipk` |
| App Icon (400x400) | `icone-400.png` |
| App Tile Color | `#02257C` |
| Primary Screenshot (1280x720) | tela inicial com canais: **falta**, precisa do login de teste |
| Secondary Screenshots (2 a 5) | `captura-1-login-1280x720.png` + player e lista de canais: **faltam** |
| Launcher Background (1920x1080) | `fundo-launcher-1920x1080.png` |
| Splash Screen (1920x1080) | `tv/webos/splash.png` |
| Self-check list | modelo da LG (botao Template), respostas abaixo |
| UX Scenario | modelo da LG (botao Template), texto abaixo |
| Textos | "Ficha da loja" em `docs/PUBLICAR.md` |

A LG diz que reprova envio sem checklist, com checklist antigo ou com N/A indevido.

## Respostas do checklist
Testado em navegador das mesmas versoes das TVs, **nao em TV fisica**. A LG pede resultado real:
repita numa TV LG antes de marcar PASS.

| Item | Situacao |
|---|---|
| Setas, OK e Voltar em todas as telas | ok no navegador (login, inicio, canais, busca, conta, player) |
| Voltar na primeira tela | chama `platformBack()`: a TV mostra o aviso de saida ou a tela inicial. Conferir na TV |
| Efeito de selecao em todo objeto | ok (setas e cursor) |
| Letra minima 20px, botao minimo 75px | textos ok; botao de favoritos/qualidade 76px |
| Play e Pause do controle | teclas separadas; conferir na TV |
| Teclado virtual da LG no login e na busca | conferir na TV |
| Video ao vivo (HLS) | conferir na TV com o login de teste |
| Conteudo adulto | canais "Adultos" e 18+ ficam fora do app |
| Senhas no codigo | nenhuma. Com "Manter conectado", a senha do assinante fica no armazenamento da TV sem criptografia, porque a API nao renova a sessao |

## UX Scenario (texto em ingles para o testador)
1. **Launch.** Splash screen, then the sign-in screen. Focus starts on "Usuário" (username).
2. **Sign in.** Enter the test account, move down to "Entrar" and press OK. A wrong password shows an error message.
3. **Home.** Focus starts on "Assistir agora" (watch now). Below: categories, highlights and all channels. The left menu has Home, Channels, Search and Account.
4. **Watch.** Press OK on a channel. Live video starts. Left/Right browses the channel strip, OK switches, Channel Up/Down zaps, number keys jump to a channel. Controls hide after 4 seconds; any arrow key shows them.
5. **Player options.** Heart adds a favourite. Gear opens picture quality.
6. **Search.** Type a channel name, number or category.
7. **Account.** Preferences, clear history and "Sair da conta" (sign out).
8. **Back.** Closes the open panel, then the player, then returns to Home. On Home and on the sign-in screen it calls the system exit behaviour.

Service: live TV for Connect Telecom subscribers in Brazil. Test account: (preencher). No in-app purchases, no ads by the app.
