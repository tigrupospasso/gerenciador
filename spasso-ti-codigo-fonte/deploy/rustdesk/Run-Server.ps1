$ErrorActionPreference='Stop'
$program=$PSScriptRoot
$data=Join-Path $env:ProgramData 'SpassoTIHost'
$config=Get-Content -LiteralPath (Join-Path $data 'host.json') -Raw | ConvertFrom-Json
$children=@{}
try {
 while($true){
  foreach($name in @('hbbs','hbbr')){
   if(!$children[$name] -or $children[$name].HasExited){
    $arguments=@('-k','_');if($name -eq 'hbbs'){$arguments+=@('-r',$config.relay)}
    $children[$name]=Start-Process -FilePath (Join-Path $program ($name+'.exe')) -ArgumentList $arguments -WorkingDirectory $data -WindowStyle Hidden -RedirectStandardOutput (Join-Path $data ($name+'.log')) -RedirectStandardError (Join-Path $data ($name+'-error.log')) -PassThru
   }
  }
  Start-Sleep -Seconds 10
 }
}finally{foreach($child in $children.Values){if(!$child.HasExited){Stop-Process -Id $child.Id -Force}}}
