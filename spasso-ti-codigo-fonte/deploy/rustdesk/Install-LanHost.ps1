#Requires -RunAsAdministrator
param([Parameter(Mandatory=$true)][string]$ServerIP,[string]$PreparedFolder,[string]$StatusFile)
$ErrorActionPreference='Stop'
$result=@{ok=$false;stage='starting'}
try {
 $address=[System.Net.IPAddress]::Parse($ServerIP)
 if($address.AddressFamily -ne 'InterNetwork' -or $ServerIP -notmatch '^(10\.|192\.168\.|172\.(1[6-9]|2[0-9]|3[01])\.)'){throw 'Use o IPv4 privado deste PC na rede da empresa.'}
 $program=Join-Path $env:ProgramFiles 'SpassoTIHost'
 $data=Join-Path $env:ProgramData 'SpassoTIHost'
 foreach($path in @($program,$data)){
  New-Item -ItemType Directory -Force -Path $path | Out-Null
  if((Get-Item -LiteralPath $path).Attributes -band [IO.FileAttributes]::ReparsePoint){throw 'Pasta de servidor inválida.'}
  $acl=New-Object Security.AccessControl.DirectorySecurity
  $acl.SetAccessRuleProtection($true,$false)
  $admins=New-Object Security.Principal.SecurityIdentifier('S-1-5-32-544');$system=New-Object Security.Principal.SecurityIdentifier('S-1-5-18');$acl.SetOwner($admins)
  foreach($sid in @($admins,$system)){$acl.AddAccessRule((New-Object Security.AccessControl.FileSystemAccessRule($sid,'FullControl','ContainerInherit,ObjectInherit','None','Allow')))}
  Set-Acl -LiteralPath $path -AclObject $acl
 }
 if(!$PreparedFolder){throw 'Indique a pasta preparada com downloads e servidor extraído.'}
 $prepared=(Resolve-Path -LiteralPath $PreparedFolder).Path
 $manifest=Get-Content -LiteralPath (Join-Path $PSScriptRoot 'releases.json') -Raw | ConvertFrom-Json
 foreach($asset in $manifest){$file=Join-Path $prepared ('downloads/'+$asset.name);if((Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash.ToLowerInvariant() -ne $asset.sha256){throw 'A integridade do download não confere.'}}
 $oldTask=Get-ScheduledTask -TaskName 'SpassoTI-RustDeskServer' -ErrorAction SilentlyContinue
 if($oldTask){Stop-ScheduledTask -TaskName 'SpassoTI-RustDeskServer';Start-Sleep -Seconds 2}
 $archive=$manifest | Where-Object {$_.name -like 'rustdesk-server-*.zip'}
 $packageFolder=Join-Path $data 'package'
 Expand-Archive -LiteralPath (Join-Path $prepared ('downloads/'+$archive.name)) -DestinationPath $packageFolder -Force
 $server=Get-ChildItem -LiteralPath $packageFolder -Filter hbbs.exe -File -Recurse | Select-Object -First 1
 $oldServer=Get-ChildItem -LiteralPath (Join-Path $prepared 'server') -Filter hbbs.exe -File -Recurse | Select-Object -First 1
 if(!$server){throw 'Servidor RustDesk não encontrado.'}
 foreach($name in @('hbbs','hbbr')){
  $source=Join-Path $server.DirectoryName ($name+'.exe')
  $destination=Join-Path $program ($name+'.exe')
  $oldSource=if($oldServer){Join-Path $oldServer.DirectoryName ($name+'.exe')}else{''}
  foreach($process in Get-Process -Name $name -ErrorAction SilentlyContinue){if($process.Path -in @($source,$oldSource,$destination)){Stop-Process -Id $process.Id -Force}}
  Copy-Item -LiteralPath $source -Destination (Join-Path $program ($name+'.exe')) -Force
 }
 $oldData=Join-Path $prepared 'data'
 if(!(Test-Path -LiteralPath (Join-Path $data 'id_ed25519')) -and (Test-Path -LiteralPath (Join-Path $oldData 'id_ed25519'))){Get-ChildItem -LiteralPath $oldData -File | Copy-Item -Destination $data}
 @{server=$ServerIP;relay=($ServerIP+':21117')} | ConvertTo-Json | Set-Content -Encoding UTF8 -LiteralPath (Join-Path $data 'host.json')
 Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'Run-Server.ps1') -Destination (Join-Path $program 'Run-Server.ps1') -Force
 foreach($rule in @(@{name='SpassoTI RustDesk ID TCP';exe='hbbs.exe';protocol='TCP';ports=@('21115','21116')},@{name='SpassoTI RustDesk ID UDP';exe='hbbs.exe';protocol='UDP';ports=@('21116')},@{name='SpassoTI RustDesk Relay';exe='hbbr.exe';protocol='TCP';ports=@('21117')})){
  if(!(Get-NetFirewallRule -DisplayName $rule.name -ErrorAction SilentlyContinue)){New-NetFirewallRule -DisplayName $rule.name -Direction Inbound -Action Allow -Program (Join-Path $program $rule.exe) -Protocol $rule.protocol -LocalPort $rule.ports -RemoteAddress LocalSubnet -Profile Any | Out-Null}
 }
 $action=New-ScheduledTaskAction -Execute (Join-Path $env:SystemRoot 'System32/WindowsPowerShell/v1.0/powershell.exe') -Argument ('-NoProfile -ExecutionPolicy RemoteSigned -File "'+(Join-Path $program 'Run-Server.ps1')+'"')
 $trigger=New-ScheduledTaskTrigger -AtStartup
 $principal=New-ScheduledTaskPrincipal -UserId 'SYSTEM' -LogonType ServiceAccount -RunLevel Highest
 $settings=New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit ([TimeSpan]::Zero) -RestartCount 3 -RestartInterval (New-TimeSpan -Minutes 1)
 Register-ScheduledTask -TaskName 'SpassoTI-RustDeskServer' -Action $action -Trigger $trigger -Principal $principal -Settings $settings -Force | Out-Null
 Start-ScheduledTask -TaskName 'SpassoTI-RustDeskServer'
 $client=Join-Path $env:ProgramFiles 'RustDesk/rustdesk.exe'
 if(!(Test-Path -LiteralPath $client)){$package=$manifest | Where-Object {$_.name -like 'rustdesk-*-x86_64.exe'};Start-Process -FilePath (Join-Path $prepared ('downloads/'+$package.name)) -ArgumentList '--silent-install' -WindowStyle Hidden -Wait}
 for($i=0;$i -lt 30 -and !(Test-Path -LiteralPath $client);$i++){Start-Sleep -Seconds 1}
 if(!(Test-Path -LiteralPath $client)){throw 'O cliente RustDesk não concluiu a instalação.'}
 Start-Process -FilePath $client -ArgumentList '--install-service' -WindowStyle Hidden -Wait
 for($i=0;$i -lt 20 -and !(Test-Path -LiteralPath (Join-Path $data 'id_ed25519.pub'));$i++){Start-Sleep -Seconds 1}
 $key=(Get-Content -LiteralPath (Join-Path $data 'id_ed25519.pub') -Raw).Trim()
 foreach($option in @(@('custom-rendezvous-server',$ServerIP),@('relay-server',($ServerIP+':21117')),@('key',$key),@('approve-mode','click'))){Start-Process -FilePath $client -ArgumentList @('--option',$option[0],$option[1]) -WindowStyle Hidden -Wait}
 $result=@{ok=$true;stage='installed';server=$ServerIP;relay=($ServerIP+':21117');key=$key;task='SpassoTI-RustDeskServer'}
}catch{$result.error=$_.Exception.Message}finally{if($StatusFile){$result | ConvertTo-Json | Set-Content -Encoding UTF8 -LiteralPath $StatusFile}else{$result | ConvertTo-Json}}
if(!$result.ok){exit 1}
