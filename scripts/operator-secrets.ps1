#requires -Version 7.3
[CmdletBinding()]
param(
    [Parameter(Mandatory)][ValidateSet('Sources','Sync','Status','Run','Clear')][string]$Action,
    [string[]]$Profile,
    [string]$Command,
    [string[]]$ArgumentList = @()
)
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
. "$PSScriptRoot/operator/cache.ps1"
$config = Get-Content -Raw -LiteralPath "$PSScriptRoot/../config/operator-secrets.json" | ConvertFrom-Json -AsHashtable
if (!$Profile) {
    if ($Action -notin 'Sources','Status') { throw "$Action requires an explicit -Profile." }
    $Profile = @($config.profiles.Keys)
}
foreach ($name in $Profile) {
    if (!$config.profiles.Contains($name) -or $name -cnotmatch '^[a-z][a-z0-9-]*$') { throw "Unknown profile: $name" }
}
if ($Action -eq 'Sources') {
    foreach ($name in $Profile) {
        $spec = $config.profiles[$name]
        foreach ($entry in $spec.fields.GetEnumerator()) {
            [pscustomobject]@{ Profile=$name; Variable=$entry.Key; Reference="op://$($config.vault)/$($spec.item)/$($entry.Value)" }
        }
    }
    return
}
if (!$IsWindows) { throw 'Use the operator Windows identity for the local credential cache.' }
$directory = Join-Path ([Environment]::GetFolderPath('LocalApplicationData')) 'PixiPlayground/secrets'
if ($Action -eq 'Run') {
    if (!$Command) { throw 'Run requires -Command with a native executable.' }
    exit (Invoke-CachedCommand $config $Profile $directory $Command $ArgumentList)
}
if ($Action -eq 'Sync') {
    Sync-CachedProfile $config $Profile $directory
    foreach ($name in $Profile) { Write-Output "Synced $name." }
    return
}
foreach ($name in $Profile) {
    $path = Join-Path $directory "$name.dpapi"
    switch ($Action) {
        Status {
            if (!(Test-Path -LiteralPath $path)) { Write-Output "$name  missing"; continue }
            $record = Read-CachedProfile $config $name $directory
            Write-Output "$name  cached  $($record.synced)"
        }
        Clear {
            if (Test-Path -LiteralPath $path) {
                Assert-PrivateOperatorPath $directory
                Assert-PrivateOperatorPath $path
                Remove-Item -LiteralPath $path -Force
            }
            Write-Output "Cleared $name."
        }
    }
}
