# Colocar no ar em apptv.telecomconnect.com.br

## 1. DNS
No DNS de `telecomconnect.com.br`, crie um registro **A**:
`apptv` -> IP publico do servidor. Portas 80 e 443 abertas.

## 2. Servidor (Linux com Docker)
```bash
git clone <repo> connect-tv && cd connect-tv/deploy
cp .env.example .env            # edite ADMIN_PASSWORD
nano config/config.json         # assinantes (chave -> usuario/senha)
docker compose up -d --build
```
O Caddy emite o HTTPS sozinho (Let's Encrypt) assim que o DNS apontar.

## 3. Conferir
- `https://apptv.telecomconnect.com.br/health` -> `{"ok":true,...}`
- `https://apptv.telecomconnect.com.br/` -> pede usuario/senha do admin
- `https://apptv.telecomconnect.com.br/app` -> o app

O painel `/` so abre com `ADMIN_PASSWORD` definido (fora de localhost).
Nao use a senha de teste em producao.
