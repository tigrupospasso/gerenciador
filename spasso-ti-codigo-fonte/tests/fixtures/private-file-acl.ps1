param([string]$ProjectRoot)
$ErrorActionPreference = 'Stop'
$fixtureRoot = Join-Path $ProjectRoot 'tests/fixtures'
foreach ($name in @('start-docker-windows.ps1','publish-quick-windows.ps1')) {
    $tokens=$null; $errors=$null
    $ast=[Management.Automation.Language.Parser]::ParseFile((Join-Path $ProjectRoot ('scripts/' + $name)),[ref]$tokens,[ref]$errors)
    if($errors.Count){throw 'Syntax error'}
    $definition=$ast.Find({param($node) $node -is [Management.Automation.Language.FunctionDefinitionAst] -and $node.Name -eq 'Protect-PrivateFile'},$true).Extent.Text
    Invoke-Expression $definition
    $path=Join-Path $fixtureRoot ('acl-fixture-' + [Guid]::NewGuid().ToString('N') + '.tmp')
    try {
        [IO.File]::WriteAllText($path,'fixture without secrets')
        $item=New-Object IO.FileInfo($path)
        $ownerBefore=$item.GetAccessControl([Security.AccessControl.AccessControlSections]::Owner).GetOwner([Security.Principal.SecurityIdentifier]).Value
        Protect-PrivateFile $path
        $acl=$item.GetAccessControl([Security.AccessControl.AccessControlSections]::Access)
        if(-not $acl.AreAccessRulesProtected){throw 'DACL inheritance not disabled'}
        $rules=@($acl.GetAccessRules($true,$true,[Security.Principal.SecurityIdentifier]))
        $current=[Security.Principal.WindowsIdentity]::GetCurrent().User.Value
        $expected=@($current,'S-1-5-18','S-1-5-32-544') | Select-Object -Unique
        if($rules.Count -ne $expected.Count){throw 'Unexpected number of access rules'}
        foreach($rule in $rules){
            if($rule.IdentityReference.Value -notin $expected -or $rule.IsInherited -or $rule.AccessControlType -ne 'Allow' -or $rule.FileSystemRights -ne 'FullControl'){throw 'Unexpected access rule'}
        }
        if($item.GetAccessControl([Security.AccessControl.AccessControlSections]::Owner).GetOwner([Security.Principal.SecurityIdentifier]).Value -ne $ownerBefore){throw 'Owner changed'}
        if([IO.File]::ReadAllText($path) -ne 'fixture without secrets'){throw 'Contents changed'}
    } finally {if(Test-Path -LiteralPath $path){[IO.File]::Delete($path)}}
}
$principal=New-Object Security.Principal.WindowsPrincipal([Security.Principal.WindowsIdentity]::GetCurrent())
'ACL_OK elevated=' + $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
