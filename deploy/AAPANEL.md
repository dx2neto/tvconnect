# Instalar no aaPanel (apptv.telecomconnect.com.br)

Sem Docker. O aaPanel roda o Node e o Nginx dele faz o HTTPS.

## 1. Pré-requisitos (App Store do aaPanel)
- **Nginx**
- **Node.js version manager** (instale o Node 18 ou superior)
- (opcional) **PM2 Manager**, se preferir ele ao "Node project"

## 2. Enviar os arquivos
Em *Files*, crie `/www/wwwroot/apptv` e envie o conteúdo do repositório
(`connect.js`, `public/`, `config.example.json`), por git clone ou zip.
Não envie `node_modules`, `mobile/` nem `dist/`; o servidor não usa nada disso.

## 3. Configuração
Copie `config.example.json` para `config.json` e edite:
- `publicBase`: `https://apptv.telecomconnect.com.br`
- `port`: `8080` (ou outra livre)
- `subscribers`: usuários/senhas

Permissão: `chmod 600 config.json`.

## 4. Criar o projeto Node
*Website → Node project → Add Node project*:
- Path: `/www/wwwroot/apptv`
- Run command: `node connect.js`  (não tem `npm install`, zero dependências)
- Port: `8080`
- Domain: `apptv.telecomconnect.com.br`  (o aaPanel já cria o proxy reverso)
- Variáveis de ambiente (obrigatório):
  - `ADMIN_PASSWORD` = senha forte do painel `/admin`
  - `ADMIN_USER` = admin (ou outro)
  - `PUBLIC_BASE` = https://apptv.telecomconnect.com.br

## 5. DNS e SSL
- No DNS de `telecomconnect.com.br`, crie um registro **A**
  `apptv` apontando para o IP do servidor.
- No aaPanel: *Website → apptv → SSL → Let's Encrypt → Apply*, e ligue **Force HTTPS**.

## 6. Conferir
- `https://apptv.telecomconnect.com.br/health` deve responder ok
- `https://apptv.telecomconnect.com.br/app` abre o app
- `https://apptv.telecomconnect.com.br/admin` pede usuário e senha

## 7. Pontos de atenção
- Libere a porta 80 e 443 no firewall do aaPanel e no da nuvem. A 8080 não precisa ficar aberta.
- Se o proxy reverso do aaPanel tiver cache ligado, desligue-o para
  `/s/` e `/playlist.m3u`.
- Para atualizar: envie os arquivos novos e use *Restart* no Node project.
