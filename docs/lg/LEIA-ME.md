# Connect TV na loja da LG (LG Apps)

Envio em https://seller.lgappstv.com (App Management > App Submission). Fontes: guia da LG
(https://webostv.developer.lge.com/distribute/app-approval-process e `/distribute/app-self-checklist`)
e o passo a passo da Brightcove (tamanhos das imagens). Conferido em 26/12/2026.

## Arquivos do envio
| Campo | O que enviar |
|---|---|
| App ID | `br.com.telecomconnect.tv` (nao pode mudar depois) |
| Plataforma | webOS TV 5.0 (2020) ou mais nova; dois pacotes: 1920x1080 (so TVs 4K) e 1280x720 (TVs Full HD) |
| File | `br.com.telecomconnect.tv_1.5.0_all.ipk` e o `.ipk` feito de `dist/tv/webos-720`; salvar um arquivo antes de enviar o outro |
| App Icon (400x400) | `icone-400.png` |
| App Tile Color | `#02257C` |
| Primary Screenshot (1280x720) | tela inicial com canais: **falta**, precisa do login de teste |
| Secondary Screenshots (2 a 5) | `captura-1-login-1280x720.png` + player e lista de canais: **faltam** |
| Launcher Background (1920x1080) | `fundo-launcher-1920x1080.png` |
| Splash Screen (1920x1080) | `tv/webos/splash.png` |
| Self-check list | `checklist-lg-rascunho.xlsx` (veja abaixo) |
| UX Scenario | `roteiro-lg-rascunho.pptx` (veja abaixo) |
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
| Play, Pause e OK no player | ok no navegador; conferir na TV |
| Teclado virtual da LG no login e na busca | conferir na TV |
| Video ao vivo (HLS) | conferir na TV com o login de teste |
| Conteudo adulto | canais "Adultos" e 18+ ficam fora do app |
| Senhas no codigo | nenhuma. Com "Manter conectado", a senha do assinante fica no armazenamento da TV sem criptografia, porque a API nao renova a sessao |

## Checklist e roteiro nos modelos da LG
Preenchidos nos modelos oficiais (checklist 5.0 e UX Scenario 4.3), como rascunho, na pasta `lg/` dos arquivos do projeto:
`checklist-lg-rascunho.xlsx` e `roteiro-lg-rascunho.pptx`. Eles nao ficam aqui porque vao receber o login de teste e este
repositorio e publico. Antes de enviar:
- Checklist: os N/A ja estao marcados. Os itens em branco dependem do teste numa TV LG.
- Roteiro: trocar as telas com "Canal de teste" por telas reais e preencher data, login de teste e "Geo-IP Block".

## Regras da LG que afetam este app
- **Paid Content: "Subscription".** A LG considera pago o app cuja assinatura e paga fora dele.
- **Login de teste em varios aparelhos.** Se cada login so funciona em um aparelho, a LG pede pelo menos 20 logins.
- **Bloqueio por pais.** Se os canais so abrem no Brasil, marque "Yes" em Geo-IP e libere os IPs que a LG informar.
