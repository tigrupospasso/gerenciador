$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
Set-Location -LiteralPath $projectRoot
function New-Secret {
    $bytes = New-Object byte[] 24
    $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
    try { $rng.GetBytes($bytes) } finally { $rng.Dispose() }
    return -join ($bytes | ForEach-Object { $_.ToString('x2') })
}
function Protect-PrivateFile([string]$Path) {
    $acl = New-Object System.Security.AccessControl.FileSecurity
    $acl.SetAccessRuleProtection($true, $false)
    $sid = [System.Security.Principal.WindowsIdentity]::GetCurrent().User
    # Modifica somente a DACL; nao altera proprietario nem auditoria (SACL).
    foreach ($owner in @($sid, [System.Security.Principal.SecurityIdentifier]'S-1-5-18', [System.Security.Principal.SecurityIdentifier]'S-1-5-32-544')) {
        $acl.AddAccessRule((New-Object System.Security.AccessControl.FileSystemAccessRule($owner, 'FullControl', 'Allow')))
    }
    $item = New-Object System.IO.FileInfo($Path)
    if ($PSVersionTable.PSEdition -eq 'Desktop') {
        $item.SetAccessControl($acl)
    } else {
        [System.IO.FileSystemAclExtensions]::SetAccessControl($item, $acl)
    }
}
try {
    Write-Host "`nSpasso TI - servidor Docker no Windows`n" -ForegroundColor Cyan
    $dockerCommand = Get-Command docker.exe -ErrorAction SilentlyContinue
    if ($dockerCommand) { $docker = $dockerCommand.Source }
    else { $docker = Join-Path $env:ProgramFiles 'Docker\Docker\resources\bin\docker.exe' }
    if (-not (Test-Path -LiteralPath $docker)) { throw 'Docker Desktop nao encontrado. Instale e abra o Docker Desktop primeiro.' }
    & $docker info --format '{{.ServerVersion}}' 2>$null | Out-Null
    if ($LASTEXITCODE -ne 0) { throw 'Abra o Docker Desktop, aguarde Engine running e execute novamente este atalho pelo Windows.' }
    & $docker compose version | Out-Null
    if ($LASTEXITCODE -ne 0) { throw 'Docker Compose nao esta disponivel.' }
    $envPath = Join-Path $projectRoot '.env'
    if (-not (Test-Path -LiteralPath $envPath)) {
        $adminPassword = New-Secret
        $dbPassword = New-Secret
        $config = @"
NODE_ENV=development
HOST=127.0.0.1
PORT=3000
PUBLIC_ORIGIN=http://localhost:3000
ADMIN_EMAIL=admti@spasso.com.br
ADMIN_PASSWORD=$adminPassword
STORE=postgres
DATABASE_URL=postgres://assettrack:${dbPassword}@db:5432/assettrack
POSTGRES_PASSWORD=$dbPassword
ONLINE_SECONDS=180
INSTALLER_ENABLED=false
INSTALLER_ORIGIN=https://localhost
"@
        [System.IO.File]::WriteAllText($envPath, $config, (New-Object System.Text.UTF8Encoding($false)))
        Protect-PrivateFile $envPath
    }
    $values = @{}
    foreach ($line in [System.IO.File]::ReadAllLines($envPath)) {
        if ($line -match '^\s*([A-Z_]+)\s*=(.*)$') { $values[$matches[1]] = $matches[2].Trim() }
    }
    if ($values['NODE_ENV'] -eq 'production' -or $values['PUBLIC_ORIGIN'] -notin @('http://localhost:3000','http://127.0.0.1:3000')) {
        throw 'Esta pasta ja tem outra hospedagem configurada. Use o Compose correspondente para preservar o endereco existente.'
    }
    foreach ($key in @('ADMIN_EMAIL','ADMIN_PASSWORD','POSTGRES_PASSWORD','DATABASE_URL')) {
        if ([string]::IsNullOrWhiteSpace($values[$key])) { throw "O .env existente esta incompleto: $key. Nenhuma configuracao foi substituida." }
    }
    if ($values['ADMIN_PASSWORD'].Length -lt 8) { throw 'A senha inicial precisa ter pelo menos oito caracteres.' }
    if ([string]::IsNullOrWhiteSpace($values['REMOTE_ACCESS_KEY'])) {
        $keyBytes = New-Object byte[] 32
        $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
        try { $rng.GetBytes($keyBytes) } finally { $rng.Dispose() }
        $remoteKey = [Convert]::ToBase64String($keyBytes)
        $text = [System.IO.File]::ReadAllText($envPath)
        if ($text -match '(?m)^REMOTE_ACCESS_KEY=') { $text = [regex]::Replace($text, '(?m)^REMOTE_ACCESS_KEY=.*$', ('REMOTE_ACCESS_KEY=' + $remoteKey)) }
        else { $text += "`nREMOTE_ACCESS_KEY=$remoteKey`n" }
        [System.IO.File]::WriteAllText($envPath, $text, (New-Object System.Text.UTF8Encoding($false)))
        Protect-PrivateFile $envPath
    }
    & $docker compose config --quiet
    if ($LASTEXITCODE -ne 0) { throw 'A configuracao Docker nao foi validada.' }
    Write-Host 'Iniciando banco e preservando o volume existente...'
    & $docker compose up -d --wait --wait-timeout 180 db
    if ($LASTEXITCODE -ne 0) { throw 'O banco nao iniciou. Confira a mensagem do Docker acima.' }
    $backupFolder = Join-Path $projectRoot 'backups'
    New-Item -ItemType Directory -Force -Path $backupFolder | Out-Null
    $backupFile = Join-Path $backupFolder ('antes-atualizacao-' + (Get-Date -Format 'yyyyMMdd-HHmmss') + '.dump')
    & $docker compose exec -T db pg_dump -U assettrack -d assettrack -Fc -f /tmp/spasso-before-update.dump
    if ($LASTEXITCODE -ne 0) { throw 'O backup nao concluiu; o aplicativo nao foi atualizado.' }
    & $docker compose cp 'db:/tmp/spasso-before-update.dump' $backupFile
    if ($LASTEXITCODE -ne 0) { throw 'Nao foi possivel copiar o backup; o aplicativo nao foi atualizado.' }
    Protect-PrivateFile $backupFile
    Write-Host 'Preparando o painel. O primeiro build pode levar varios minutos...'
    & $docker compose up --build -d --wait --wait-timeout 900
    if ($LASTEXITCODE -ne 0) { throw 'O aplicativo nao iniciou. Os dados e o backup foram preservados.' }
    $origin = $values['PUBLIC_ORIGIN']
    $health = Invoke-RestMethod -Uri ($origin + '/healthz') -TimeoutSec 10
    if ($health.status -ne 'ok') { throw 'O painel ainda nao respondeu ao teste de saude.' }
    $credentialsPath = Join-Path $projectRoot 'ACESSO-INICIAL.txt'
    [System.IO.File]::WriteAllText($credentialsPath, "Portal: $origin`r`nEmail inicial: $($values['ADMIN_EMAIL'])`r`nSenha inicial: $($values['ADMIN_PASSWORD'])`r`n`r`nUsada somente na criacao da conta. Alteracoes posteriores de senha sao feitas no painel.`r`n", (New-Object System.Text.UTF8Encoding($false)))
    Protect-PrivateFile $credentialsPath
    Write-Host "`nPAINEL PRONTO: $origin" -ForegroundColor Green
    Write-Host ('Acesso inicial no arquivo privado: ' + $credentialsPath)
    Write-Host 'Pode fechar esta janela. O Docker mantem o servidor e os dados.'
    Write-Host 'Para agentes de outras unidades, o proximo passo e configurar o endereco HTTPS publico.'
    Start-Process $origin -WindowStyle Hidden
} catch {
    Write-Host ("`nNao foi possivel concluir: " + $_.Exception.Message) -ForegroundColor Red
    exit 1
}
