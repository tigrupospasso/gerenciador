$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
Set-Location -LiteralPath $projectRoot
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
function Save-QuickOrigin([string]$Origin) {
    [System.IO.File]::WriteAllText($quickEnv, "QUICK_PUBLIC_ORIGIN=$Origin`n", (New-Object System.Text.UTF8Encoding($false)))
    Protect-PrivateFile $quickEnv
}
function Login-Administrator([string]$Origin) {
    $email = (Read-Host 'Email do administrador do portal').Trim()
    $secure = Read-Host 'Senha atual do portal (nao aparece na tela)' -AsSecureString
    $ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
    try { $password = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr) }
    finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr) }
    $authSession = $null
    $login = $null
    try {
        if ($password.Length -lt 16) { throw 'Antes de publicar, altere sua senha no painel para uma senha exclusiva com pelo menos 16 caracteres. Depois execute este atalho novamente.' }
        $body = [Text.Encoding]::UTF8.GetBytes((@{email=$email;password=$password} | ConvertTo-Json -Compress))
        Write-Host 'Validando email e senha no portal local...'
        try {
            $response = Invoke-WebRequest -UseBasicParsing -Uri 'http://localhost:3000/api/login' -Method Post -ContentType 'application/json; charset=utf-8' -Headers @{Origin=$Origin} -Body $body -TimeoutSec 15
        } catch {
            $status = 0
            if ($_.Exception.Response) { $status = [int]$_.Exception.Response.StatusCode }
            if ($status -eq 401) { throw 'O portal local recusou o email ou a senha. Use a mesma conta de http://localhost:3000 (o portal antigo do Render tem contas separadas).' }
            throw "Nao foi possivel validar o login no portal local (HTTP $status)."
        }
        $login = $response.Content | ConvertFrom-Json
        $setCookie = [string]$response.Headers['Set-Cookie']
        if ($setCookie -notmatch '(?:^|[,;]\s*)assettrack=([A-Za-z0-9_-]{43})(?:;|$)') { throw 'O login foi aceito, mas o servidor nao devolveu uma sessao valida.' }
        # Cookie jar explicito apenas para chamadas no loopback: nao depende de como
        # Windows PowerShell importa um Set-Cookie Secure recebido por HTTP local.
        # O cookie enviado ao navegador publico continua HttpOnly/SameSite/Secure.
        $authSession = New-Object Microsoft.PowerShell.Commands.WebRequestSession
        $cookie = New-Object Net.Cookie('assettrack', $matches[1], '/', 'localhost')
        $authSession.Cookies.Add($cookie)
        Write-Host 'Login aceito. Confirmando a sessao de administrador...'
        try { $session = Invoke-RestMethod -Uri 'http://localhost:3000/api/session' -WebSession $authSession -TimeoutSec 15 }
        catch { throw 'Email e senha aceitos, mas a confirmacao da sessao local falhou. Nenhum tunel novo foi aberto.' }
        if ($session.user.role -ne 'admin') { throw 'Use uma conta Administrador do portal.' }
        return @{web=$authSession;csrf=$login.csrf;origin=$Origin}
    } finally {
        $password = $null
        if ($body -is [byte[]]) { [Array]::Clear($body, 0, $body.Length) }
        $body = $null
        $secure.Dispose()
    }
}
function Logout-Administrator($Auth) {
    if ($Auth) {
        try { Invoke-RestMethod -Uri 'http://localhost:3000/api/logout' -Method Post -ContentType 'application/json' -Body '{}' -WebSession $Auth.web -Headers @{Origin=$Auth.origin;'X-CSRF-Token'=$Auth.csrf} -TimeoutSec 10 | Out-Null } catch { }
    }
}
function Get-QuickTunnelOrigin([string]$Log) {
    # Somente logs da execucao atual chegam aqui. Nunca usar hostname de uma execucao encerrada.
    if ($Log -notmatch 'Registered tunnel connection') { return $null }
    $urls = [regex]::Matches($Log, 'https://[a-z0-9-]+\.trycloudflare\.com')
    if ($urls.Count -gt 0) { return $urls[$urls.Count-1].Value }
    return $null
}
function Wait-PublicPortal([string]$Origin, [int]$TimeoutSeconds = 180) {
    $clock = [Diagnostics.Stopwatch]::StartNew()
    $lastStatus = 'sem resposta'
    while ($clock.Elapsed.TotalSeconds -lt $TimeoutSeconds) {
        try {
            $health = Invoke-RestMethod -Uri ($Origin + '/healthz') -TimeoutSec 10
            if ($health.status -eq 'ok') { return }
            $lastStatus = 'resposta diferente do portal'
        } catch {
            $lastStatus = 'falha de rede ou DNS'
            if ($_.Exception.Response) { $lastStatus = 'HTTP ' + [int]$_.Exception.Response.StatusCode }
        }
        Write-Host ('Aguardando conexao publica (' + $lastStatus + ')...')
        Start-Sleep -Seconds 3
    }
    throw ('O portal local esta iniciado, mas o tunel publico nao ficou acessivel: ' + $lastStatus + '. Consulte o diagnostico indicado abaixo.')
}
$auth = $null
$startedTunnel = $false
$completed = $false
try {
    Write-Host "`nSpasso TI - publicacao gratuita para testes`n" -ForegroundColor Cyan
    $command = Get-Command docker.exe -ErrorAction SilentlyContinue
    if ($command) { $docker = $command.Source } else { $docker = Join-Path $env:ProgramFiles 'Docker\Docker\resources\bin\docker.exe' }
    if (-not (Test-Path -LiteralPath $docker)) { throw 'Abra o Docker Desktop e inicie o servidor primeiro.' }
    & $docker info --format '{{.ServerVersion}}' 2>$null | Out-Null
    if ($LASTEXITCODE -ne 0) { throw 'Docker indisponivel. Aguarde Engine running.' }
    $values = @{}
    foreach ($line in [IO.File]::ReadAllLines((Join-Path $projectRoot '.env'))) {
        if ($line -match '^\s*([A-Z_]+)\s*=(.*)$') { $values[$matches[1]] = $matches[2].Trim() }
    }
    if ([string]::IsNullOrWhiteSpace($values['REMOTE_ACCESS_KEY'])) { throw 'Execute INICIAR-SERVIDOR.cmd primeiro para preparar a chave de acesso remoto.' }
    $private = Join-Path $projectRoot 'deploy\windows\private'
    New-Item -ItemType Directory -Path $private -Force | Out-Null
    $quickEnv = Join-Path $private 'quick.env'
    $oldOrigin = $null
    if (Test-Path -LiteralPath $quickEnv) {
        $saved = [IO.File]::ReadAllText($quickEnv)
        if ($saved -match '(?m)^QUICK_PUBLIC_ORIGIN=(https://[a-z0-9-]+\.trycloudflare\.com)\s*$') { $oldOrigin = $matches[1] }
    }
    $origin = $values['PUBLIC_ORIGIN']
    if ($oldOrigin) { $origin = $oldOrigin }
    # Login com a origem realmente anunciada pelo CSP, inclusive apos tentativa interrompida.
    $page = Invoke-WebRequest -Uri 'http://localhost:3000/' -UseBasicParsing -TimeoutSec 15
    $csp = [string]$page.Headers['Content-Security-Policy']
    if ($csp -match 'connect-src ''self'' (wss?://[^; ]+)') { $origin = $matches[1] -replace '^ws','http' }
    $auth = Login-Administrator $origin
    Logout-Administrator $auth
    $auth = $null
    if (-not $oldOrigin) { Save-QuickOrigin 'https://localhost' }
    $composeArgs = @('compose','--env-file','.env','--env-file',$quickEnv,'-f','compose.yaml','-f','compose.quick.yaml')
    & $docker @composeArgs config --quiet
    if ($LASTEXITCODE -ne 0) { throw 'Configuracao Docker invalida.' }
    $running = & $docker @composeArgs ps --status running -q quick-tunnel
    if (-not $running) {
        & $docker @composeArgs up -d --no-deps quick-tunnel
        if ($LASTEXITCODE -ne 0) { throw 'Nao foi possivel iniciar Cloudflare Tunnel.' }
        $startedTunnel = $true
    }
    $tunnelId = & $docker @composeArgs ps -q quick-tunnel
    if (-not $tunnelId) { throw 'O container do tunel nao foi encontrado.' }
    $tunnelStartedAt = & $docker inspect --format '{{.State.StartedAt}}' $tunnelId
    if ($LASTEXITCODE -ne 0 -or -not $tunnelStartedAt) { throw 'Nao foi possivel identificar a execucao atual do tunel.' }
    Write-Host 'Aguardando endereco HTTPS e conexao ativa com Cloudflare...'
    $publicOrigin = $null
    for ($attempt=0; $attempt -lt 45; $attempt++) {
        $log = (& $docker @composeArgs logs --since $tunnelStartedAt --no-color --tail 1000 quick-tunnel 2>&1 | Out-String)
        $publicOrigin = Get-QuickTunnelOrigin $log
        if ($publicOrigin) { break }
        Start-Sleep -Seconds 2
    }
    if (-not $publicOrigin) { throw 'O tunel nao confirmou conexao com Cloudflare. Consulte o diagnostico indicado abaixo.' }
    Write-Host 'Fazendo backup do banco antes da atualizacao...'
    $backupFolder = Join-Path $projectRoot 'backups'
    New-Item -ItemType Directory -Path $backupFolder -Force | Out-Null
    $backup = Join-Path $backupFolder ('antes-publicacao-' + (Get-Date -Format 'yyyyMMdd-HHmmss') + '.dump')
    & $docker @composeArgs exec -T db pg_dump -U assettrack -d assettrack -Fc -f /tmp/spasso-before-public.dump
    if ($LASTEXITCODE -ne 0) { throw 'Backup falhou; publicacao interrompida.' }
    & $docker @composeArgs cp 'db:/tmp/spasso-before-public.dump' $backup
    if ($LASTEXITCODE -ne 0) { throw 'Nao foi possivel salvar o backup.' }
    Protect-PrivateFile $backup
    Save-QuickOrigin $publicOrigin
    Write-Host 'Preparando portal e instalador para o endereco publico. Aguarde o build...'
    & $docker @composeArgs up --build -d --wait --wait-timeout 900 app
    if ($LASTEXITCODE -ne 0) { throw 'Build ou inicializacao falhou. Dados e backup preservados.' }
    Wait-PublicPortal $publicOrigin
    Write-Host 'Confirme novamente o login para ativar o modo remoto pela internet.'
    $auth = Login-Administrator $publicOrigin
    $remote = @{enabled=$true;provider='ultravnc';scope='internet';unattended=$true} | ConvertTo-Json -Compress
    Invoke-RestMethod -Uri 'http://localhost:3000/api/settings/remote' -Method Post -ContentType 'application/json' -Body $remote -WebSession $auth.web -Headers @{Origin=$publicOrigin;'X-CSRF-Token'=$auth.csrf} -TimeoutSec 15 | Out-Null
    $session = Invoke-RestMethod -Uri 'http://localhost:3000/api/session' -WebSession $auth.web -TimeoutSec 15
    if (-not $session.installerReady) { throw 'Instalador ainda indisponivel.' }
    Logout-Administrator $auth
    $auth = $null
    [IO.File]::WriteAllText((Join-Path $projectRoot 'LINK-TESTE.txt'), "$publicOrigin`r`nTemporario: recriar o tunel pode mudar este endereco.`r`n", (New-Object System.Text.UTF8Encoding($false)))
    $completed = $true
    Write-Host "`nPORTAL DE TESTE PUBLICADO: $publicOrigin" -ForegroundColor Green
    Write-Host 'Abra esse endereco no celular com Wi-Fi desligado para testar por outra rede.'
    Write-Host 'Gere os links de Cadastro rapido nesse endereco. Nao use localhost para instalar agentes.'
    Write-Host 'Nao pare/recrie quick-tunnel: o endereco pode mudar e exigir novo vinculo dos agentes.'
    Write-Host 'Use este atalho para retomar; INICIAR-SERVIDOR.cmd volta ao modo local.'
    Start-Process $publicOrigin -WindowStyle Hidden
} catch {
    Write-Host ("`nNao foi possivel concluir: " + $_.Exception.Message) -ForegroundColor Red
    if ($composeArgs -and $tunnelStartedAt) {
        try {
            $diagnostic = Join-Path $private 'quick-diagnostic.log'
            $recentLogs = (& $docker @composeArgs logs --since $tunnelStartedAt --no-color --tail 120 quick-tunnel 2>&1 | Out-String)
            [IO.File]::WriteAllText($diagnostic, $recentLogs, (New-Object Text.UTF8Encoding($false)))
            Protect-PrivateFile $diagnostic
            Write-Host ('Diagnostico do tunel salvo em: ' + $diagnostic)
        } catch { Write-Host 'Nao foi possivel salvar o diagnostico do tunel.' }
    }
} finally {
    Logout-Administrator $auth
    if (-not $completed -and $startedTunnel) {
        & $docker @composeArgs stop quick-tunnel | Out-Null
        Write-Host 'O tunel iniciado nesta tentativa foi parado. Nenhum volume foi removido.'
    }
}
if (-not $completed) { exit 1 }
