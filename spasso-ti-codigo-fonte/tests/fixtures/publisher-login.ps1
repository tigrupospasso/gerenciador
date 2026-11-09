$ErrorActionPreference = 'Stop'
$tokens = $null
$errors = $null
$ast = [Management.Automation.Language.Parser]::ParseFile($env:SPASSO_PUBLISHER_SCRIPT, [ref]$tokens, [ref]$errors)
if ($errors.Count) { throw 'Publisher syntax error' }
$definition = $ast.Find({param($node) $node -is [Management.Automation.Language.FunctionDefinitionAst] -and $node.Name -eq 'Login-Administrator'}, $true).Extent.Text
$definition = $definition.Replace('http://localhost:3000', $env:SPASSO_TEST_LOCAL)
Invoke-Expression $definition
function Read-Host {
    param([string]$Prompt, [switch]$AsSecureString)
    if ($AsSecureString) {
        $value = New-Object Security.SecureString
        foreach ($character in $env:SPASSO_TEST_PASSWORD.ToCharArray()) { $value.AppendChar($character) }
        return $value
    }
    return '  admin@example.test  '
}
try {
    $auth = Login-Administrator $env:SPASSO_TEST_ORIGIN
    if (-not $auth.csrf) { throw 'Missing CSRF token' }
    Invoke-RestMethod -Uri ($env:SPASSO_TEST_LOCAL + '/api/logout') -Method Post -ContentType 'application/json' -Body '{}' -WebSession $auth.web -Headers @{Origin=$auth.origin;'X-CSRF-Token'=$auth.csrf} -TimeoutSec 10 | Out-Null
    'PUBLISHER_AUTH_OK'
} catch {
    [Console]::Error.WriteLine($_.Exception.Message)
    exit 1
}
