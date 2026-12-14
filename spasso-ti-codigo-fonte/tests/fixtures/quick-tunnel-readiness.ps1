param([string]$ProjectRoot)
$ErrorActionPreference='Stop'
$tokens=$null;$errors=$null
$path=Join-Path $ProjectRoot 'scripts/publish-quick-windows.ps1'
$ast=[Management.Automation.Language.Parser]::ParseFile($path,[ref]$tokens,[ref]$errors)
if($errors.Count){throw 'Syntax error'}
foreach($name in @('Get-QuickTunnelOrigin','Wait-PublicPortal')) {
 $node=$ast.Find({param($n)$n -is [Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq $name},$true)
 Invoke-Expression $node.Extent.Text
}
$pending='Your quick Tunnel has been created: https://current-fixture.trycloudflare.com'
if(Get-QuickTunnelOrigin $pending){throw 'Accepted unconnected tunnel'}
$connected=$pending + "`nRegistered tunnel connection connIndex=0"
if((Get-QuickTunnelOrigin $connected) -ne 'https://current-fixture.trycloudflare.com'){throw 'Missing current hostname'}
if(Get-QuickTunnelOrigin 'Registered tunnel connection'){throw 'Invented hostname'}
$source=[IO.File]::ReadAllText($path)
if(-not $source.Contains('logs --since $tunnelStartedAt')){throw 'Logs not limited to current start'}
$script:probes=0
function Invoke-RestMethod {
 param($Uri,$TimeoutSec)
 $script:probes++
 if($script:probes -lt 3){
  $failure=New-Object Exception('HTTP fixture')
  $failure | Add-Member -MemberType NoteProperty -Name Response -Value @{StatusCode=530}
  throw $failure
 }
 return @{status='ok'}
}
function Start-Sleep {param($Seconds)}
Wait-PublicPortal 'https://current-fixture.trycloudflare.com' 5
if($script:probes -ne 3){throw 'Transient failures not retried'}
$timedOut=$false
try {Wait-PublicPortal 'https://current-fixture.trycloudflare.com' 0} catch {$timedOut=$true}
if(-not $timedOut){throw 'Unbounded readiness check'}
'TUNNEL_READINESS_OK'
