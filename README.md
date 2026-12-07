# Connect TV — servidor de playlist

Gera e serve listas M3U da Connect TV automaticamente: faz login na API,
mantém o token renovado (válido por 5h) e entrega a lista a players como
VLC, TiviMate, IPTV Smarters etc. Node puro, **sem dependências**.

## Como a autenticação funciona (API Connect TV)

| Passo    | Chamada                                                            |
|----------|-------------------------------------------------------------------|
| Login    | `POST /auth` `{username,password,location}` → `{token, rtoken, lifetime:18000}` |
| Renovar  | `POST /auth` `{token:<rtoken>}` → `{token}` novo                  |
| Canais   | `GET /channels?t=<token>` → JSON com os canais                    |
| Stream   | `GET /media/n/<uid>/a/playlist.m3u8?ch=<uid>&t=<token>`           |

O token vai na URL (`?t=`), não em header. Dura 5 horas. O servidor renova
sozinho (tenta o `rtoken`; se já expirou, faz login completo de novo).

## Configuração — `config.json`

```json
{
  "apiBase": "https://tv.cnnct.net.br",
  "port": 8080,
  "publicBase": "http://SEU_IP_OU_DOMINIO:8080",
  "channelsTtl": 300,
  "subscribers": {
    "chave-opaca-do-assinante": { "username": "usuario", "password": "senha" }
  }
}
```

- **`subscribers`**: a chave é um identificador opaco que vai na URL da
  lista (a senha NÃO aparece na URL). Gere uma aleatória por assinante.
- **`publicBase`**: o endereço público do servidor. É o que entra nas URLs
  do M3U, então precisa ser acessível pelo player.

## Uso

### 1) Servidor (recomendado — a lista nunca expira)

```bash
node connect.js
```

Entregue ao assinante:

```
http://SEU_IP:8080/playlist.m3u?key=chave-opaca-do-assinante
```

As URLs de stream dentro do M3U apontam para o próprio servidor
(`/s/<key>/<uid>.m3u8`), que redireciona na hora para o stream com um token
fresco. Assim a lista nunca "vence" e o token nunca é exposto ao cliente.

Rotas: `/playlist.m3u?key=`, `/s/<key>/<uid>.m3u8` (302), `/health`.

### 2) CLI (arquivo .m3u avulso, para teste rápido)

```bash
node connect.js --dump chave-opaca-do-assinante > connect-tv.m3u
```

Gera um M3U com o token **embutido direto** nas URLs. Simples, mas **expira
em ~5h** (é só rodar de novo). Bom para testar no VLC sem subir servidor.

## Segurança / produção

Este servidor guarda senhas de assinante em `config.json` para poder
relogar. Melhor ainda, já que o backend é de vocês: criar uma rota oficial
`/channels/playlist.m3u?token=<token-por-assinante>` no próprio backend,
com token revogável, limite de dispositivos e log de uso — aí nenhum
servidor intermediário precisa guardar senha. Este app resolve enquanto
essa rota não existe, ou para assinantes usarem na própria máquina.
