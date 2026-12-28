# Connect TV na Samsung (Tizen)

`cd tv && npm install && npm run build` gera `dist/tv/tizen`. A versao fica em `config.xml` e precisa subir a cada envio aceito.
Para mandar a loja, o pacote precisa ser assinado no Tizen Studio com certificado Samsung (autor + distribuidor).
Guarde o certificado de autor e a senha: toda atualizacao exige o mesmo.

`samsung.js` entra so neste pacote e cobre exigencias da loja: protetor de tela desligado durante o video,
aviso de internet caida, video parado ao sair do app e teclas Concluir/Cancelar do teclado virtual.
Ele usa os ids `v`, `play`, `lu`, `lp`, `lbtn`, `sq` e `sres` de `public/app.html`.

## O que a loja exige
- Conta no TV Seller Office (https://seller.samsungapps.com/tv/). Vendedor comum so publica nos Estados Unidos.
- Para o Brasil: virar **parceiro** (Membership > Partnership), aprovado por um Content Manager da Samsung.
  Quem nao conhece o Content Manager pede o contato no menu 1:1 Q&A.
- Para o Brasil: faixa etaria e certificado de classificacao indicativa (MJ).
- Login de teste, um por grupo de modelos de TV.
- Arquivo "Application UI Description" no modelo da Samsung, refeito a cada envio.
- Logo transparente e fundo 1920x1080, icone 512x423 (ate 300 KB cada) e 4 capturas 1920x1080 em JPG (ate 500 KB).
- Titulo igual ao `<name>` do `config.xml`, politica de privacidade no ar e e-mail de suporte.
