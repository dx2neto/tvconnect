# Connect TV para Roku

App nativo (BrightScript / SceneGraph). Faz o mesmo que o app web: login direto na API
Connect TV (`POST /auth`), lista de canais por categoria (`GET /channels?t=`), sem conteudo
adulto, e player HLS (`/media/...playlist.m3u8?t=`). Usuario e senha ficam salvos na Roku
para renovar o token (5h) sozinho.

Controle remoto: OK assiste, Voltar volta para a lista, Cima/Baixo troca de canal durante o
video, `*` na lista sai da conta. Suporta deep link (`contentId` = uid do canal).

## Empacotar
O zip precisa ter o `manifest` na raiz:

    cd tv/roku && zip -r ../../dist/connect-tv-roku.zip manifest source components images

## Testar na sua Roku (modo desenvolvedor)
1. No controle: Casa 3x, Cima 2x, Direita, Esquerda, Direita, Esquerda, Direita.
2. Anote o IP que aparece, ative o instalador e defina a senha do usuario `rokudev`.
3. No PC (mesma rede), abra `http://IP-DA-ROKU`, entre como `rokudev` e use Upload com o zip.
4. O app abre na hora. Para ver logs: `telnet IP-DA-ROKU 8085`.

## Publicar
1. developer.roku.com > Developer Dashboard > Manage My Channels > Add Channel (SDK / Beta).
2. Gere o pacote assinado na propria Roku: `http://IP-DA-ROKU/plugin_package` (antes, `genkey`
   pelo telnet porta 8080 e guarde a senha/DevID; a mesma chave e necessaria em toda versao).
3. Envie o `.pkg`, preencha a ficha (icones em `images/`, politica de privacidade
   `https://tvconnect.com.br/privacidade`, login de teste para o revisor) e:
   - **Beta**: ate 20 Rokus, convite por link, sem revisao.
   - **Publico**: passa pela certificacao da Roku.
