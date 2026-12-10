# Instalar no aaPanel (tvconnect.com.br)

Sem Docker. O aaPanel roda o Node e o Nginx dele faz o HTTPS.

## 1. Pré-requisitos (App Store do aaPanel)
- **Nginx**
- **Node.js version manager** (instale o Node 18 ou superior)
- (opcional) **PM2 Manager**, se preferir ele ao "Node project"

## 2. Enviar os arquivos
Em *Files*, crie `/www/wwwroot/tvconnect` e envie o conteúdo do repositório
(`connect.js`, `public/`, `config.example.json`), por git clone ou zip.
Não envie `node_modules`, `mobile/` nem `dist/`; o servidor não usa nada disso.

## 3. Configuração
Copie `config.example.json` para `config.json` e edite:
- `publicBase`: `https://tvconnect.com.br`
- `port`: `8080` (ou outra livre)
- `subscribers`: usuários/senhas

Permissão: `chmod 600 config.json`.

## 4. Criar o projeto Node
*Website → Node project → Add Node project*:
- Path: `/www/wwwroot/tvconnect`
- Run command: `node connect.js`  (não tem `npm install`, zero dependências)
- Port: `8080`
- Domain: `tvconnect.com.br`  (o aaPanel já cria o proxy reverso)
- Variáveis de ambiente (obrigatório):
  - `ADMIN_PASSWORD` = senha forte do painel `/admin`
  - `ADMIN_USER` = admin (ou outro)
  - `PUBLIC_BASE` = https://tvconnect.com.br

## 5. DNS e SSL
- No DNS de `tvconnect.com.br`, crie um registro **A**
  `@` (raiz) e, se quiser, `www`, apontando para o IP do servidor.
- No aaPanel: *Website → tvconnect.com.br → SSL → Let's Encrypt → Apply*, e ligue **Force HTTPS**.

## 6. Conferir
- `https://tvconnect.com.br/health` deve responder ok
- `https://tvconnect.com.br/app` abre o app
- `https://tvconnect.com.br/admin` pede usuário e senha

## 7. Painel ADM (telemetria)
- `https://tvconnect.com.br/` e o site publico; o APK para download fica em `download/connect-tv.apk`.
- `https://tvconnect.com.br/admin` mostra a qualidade de cada cliente (paradas, tempo para abrir,
  falhas, rede), os canais mais problemáticos, as playlists M3U e permite publicar um aviso nos apps.
- Os dados ficam em `/www/wwwroot/tvconnect/data/` (14 dias). O usuário do Node precisa poder
  escrever nessa pasta e em `config.json`. Para guardar em outro lugar, use a variável `DATA_DIR`.
- Os apps enviam a telemetria para `https://tvconnect.com.br/api/telemetry`. Se o seu proxy
  limitar o tamanho ou a taxa de requisições, libere essa rota.
- Privacidade (LGPD): a telemetria guarda usuário, canal, aparelho e métricas de qualidade; não guarda
  senha nem IP. Cite isso na política de privacidade exigida pelas lojas.

## 8. Pontos de atenção
- Libere a porta 80 e 443 no firewall do aaPanel e no da nuvem. A 8080 não precisa ficar aberta.
- Se o proxy reverso do aaPanel tiver cache ligado, desligue-o para
  `/s/` e `/playlist.m3u`.
- Para atualizar: envie os arquivos novos e use *Restart* no Node project.

## 9. Velocidade
- O `connect.js` já entrega HTML/JS comprimidos (brotli ou gzip), com ETag (resposta 304 quando nada mudou)
  e cache de 7 dias em `/vendor/` e `/assets/`. O Nginx repassa a compressão do Node sem refazê-la.
- No aaPanel, em *Website > tvconnect > SSL*, deixe o HTTP/2 ligado (vem ligado com o Let's Encrypt)
  e ative *Force HTTPS* (evita um redirecionamento extra a cada acesso por `http://`).
- Depois de `git pull`, as páginas em `public/` atualizam sozinhas; mudanças no `connect.js` precisam de *Restart*.
