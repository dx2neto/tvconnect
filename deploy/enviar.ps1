# Envia o pacote do servidor para o servidor via SSH (rode no PowerShell do seu PC)
# Uso:  .\enviar.ps1 -Zip .\connect-tv-servidor.zip
param([string]$Zip = ".\connect-tv-servidor.zip")
$srv  = "45.187.103.154"; $port = 22493; $usr = "woowadm.engenharia"
$key  = "C:\Users\CONNECT\.ssh\central_deploy_ed25519"
$dest = "/home/$usr/tvconnect"
$ssh  = @("-i", $key, "-p", $port, "-o", "StrictHostKeyChecking=accept-new")
scp @("-i",$key,"-P",$port,"-o","StrictHostKeyChecking=accept-new") $Zip "${usr}@${srv}:/tmp/connect-tv-servidor.zip"
ssh @ssh "$usr@$srv" "mkdir -p $dest && cd $dest && unzip -o -q /tmp/connect-tv-servidor.zip && cp -rn connect-tv-servidor/* . && rm -rf connect-tv-servidor && [ -f config.json ] || cp config.example.json config.json; node -v; ls $dest; echo; echo 'Pasta pronta: $dest (falta so criar o Node project no aaPanel apontando para ela)'"
