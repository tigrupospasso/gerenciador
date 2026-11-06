#Requires -RunAsAdministrator
param([Parameter(Mandatory=$true)][string]$ServerIP)
$ErrorActionPreference='Stop'
$folder=Join-Path $env:ProgramData 'SpassoTIHostPreparation'
$downloads=Join-Path $folder 'downloads'
New-Item -ItemType Directory -Force -Path $downloads | Out-Null
$manifest=Get-Content -LiteralPath (Join-Path $PSScriptRoot 'releases.json') -Raw | ConvertFrom-Json
foreach($asset in $manifest){
 $uri=[Uri]$asset.url
 if($uri.Scheme -ne 'https' -or $uri.Host -ne 'github.com' -or !$uri.AbsolutePath.StartsWith('/rustdesk/')){throw 'Origem de download inválida.'}
 $target=Join-Path $downloads $asset.name
 if(!(Test-Path -LiteralPath $target) -or (Get-FileHash -LiteralPath $target -Algorithm SHA256).Hash.ToLowerInvariant() -ne $asset.sha256){Invoke-WebRequest -Uri $asset.url -OutFile $target -UseBasicParsing}
 if((Get-FileHash -LiteralPath $target -Algorithm SHA256).Hash.ToLowerInvariant() -ne $asset.sha256){throw 'Download não passou pela verificação de integridade.'}
}
$archive=$manifest | Where-Object {$_.name -like 'rustdesk-server-*.zip'}
Expand-Archive -LiteralPath (Join-Path $downloads $archive.name) -DestinationPath (Join-Path $folder 'server') -Force
& (Join-Path $PSScriptRoot 'Install-LanHost.ps1') -ServerIP $ServerIP -PreparedFolder $folder
exit $LASTEXITCODE
