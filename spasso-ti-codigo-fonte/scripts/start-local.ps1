$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
Set-Location -LiteralPath $projectRoot

function New-Secret {
    $bytes = New-Object byte[] 24
    $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
    try { $rng.GetBytes($bytes) } finally { $rng.Dispose() }
    return -join ($bytes | ForEach-Object { $_.ToString('x2') })
}

try {
    Write-Host "`nSpasso TI - iniciando painel e banco local...`n" -ForegroundColor Cyan
    if (-not (Get-Command docker -ErrorAction SilentlyContinue)) {
        throw 'Instale e abra o Docker Desktop primeiro: https://www.docker.com/products/docker-desktop/ . Depois clique novamente em INICIAR.cmd.'
    }
    & docker info --format '{{.ServerVersion}}' 2>$null | Out-Null
    if ($LASTEXITCODE -ne 0) { throw 'Abra o Docker Desktop, aguarde ele ficar pronto e tente novamente.' }
    & docker compose version | Out-Null
    if ($LASTEXITCODE -ne 0) { throw 'Atualize o Docker Desktop: este iniciador precisa do Docker Compose.' }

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
DOMAIN=assettrack.example.com
ACME_EMAIL=ti@example.com
"@
        [System.IO.File]::WriteAllText($envPath, $config, (New-Object System.Text.UTF8Encoding($false)))
        Write-Host 'Configuracao criada com senhas aleatorias. Nenhuma senha padrao foi usada.'
    }
    $values = @{}
    foreach ($line in [System.IO.File]::ReadAllLines($envPath)) {
        if ($line -match '^\s*([A-Z_]+)\s*=(.*)$') { $values[$matches[1]] = $matches[2].Trim() }
    }
    if ($values['NODE_ENV'] -eq 'production' -or $values['PUBLIC_ORIGIN'] -ne 'http://localhost:3000') {
        throw 'Esta pasta ja tem configuracao de hospedagem ou outra origem. Use as instrucoes de deploy do README para preservar essa configuracao.'
    }
    if ([string]::IsNullOrWhiteSpace($values['ADMIN_PASSWORD']) -or $values['ADMIN_PASSWORD'].Length -lt 8 -or [string]::IsNullOrWhiteSpace($values['POSTGRES_PASSWORD']) -or [string]::IsNullOrWhiteSpace($values['DATABASE_URL'])) {
        throw 'O .env existente esta incompleto. Preencha as senhas e DATABASE_URL conforme .env.example. O iniciador preservou o arquivo existente.'
    }
    Write-Host 'Na primeira vez, o download pode levar alguns minutos.'
    & docker compose up --build -d
    if ($LASTEXITCODE -ne 0) { throw 'Nao foi possivel iniciar. Confira as mensagens do Docker acima (internet, porta 3000 ou espaco em disco).' }

    $ready = $false
    for ($attempt = 0; $attempt -lt 60; $attempt++) {
        try {
            $health = Invoke-RestMethod -Uri 'http://localhost:3000/healthz' -TimeoutSec 2
            if ($health.status -eq 'ok') { $ready = $true; break }
        } catch { }
        Start-Sleep -Seconds 1
    }
    if (-not $ready) { throw 'O painel ainda nao respondeu. Veja o diagnostico com: docker compose logs --tail=80 app db' }
    Write-Host "`nPAINEL PRONTO: http://localhost:3000" -ForegroundColor Green
    Write-Host ('Login inicial (primeiro uso): ' + $values['ADMIN_EMAIL'])
    Write-Host ('Senha inicial: ' + $values['ADMIN_PASSWORD'])
    Write-Host "`nApos o primeiro acesso, gerencie usuarios e senhas pelo painel. O .env nao altera contas existentes."
    Write-Host 'Pode fechar esta janela: painel e banco continuam no Docker. Para parar, use PARAR.cmd.'
    Write-Host 'Os cadastros sao preservados entre reinicios.'
    Start-Process 'http://localhost:3000' -WindowStyle Hidden
} catch {
    Write-Host ("`nNao foi possivel concluir: " + $_.Exception.Message) -ForegroundColor Red
    exit 1
}
