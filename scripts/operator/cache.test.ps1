#requires -Version 7.3
# Uses synthetic values and a temporary cache. No vault access.
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
. "$PSScriptRoot/cache.ps1"
$config = Get-Content -Raw "$PSScriptRoot/../../config/operator-secrets.json" | ConvertFrom-Json -AsHashtable
$directory = Join-Path ([IO.Path]::GetTempPath()) ('pixi-cache-test-' + [guid]::NewGuid().ToString('N'))
$failRead = $false
$omitLast = $false
$script:vaultReads = 0
function op {
    $script:vaultReads++
    $global:LASTEXITCODE = [int]$failRead
    if (!$failRead) {
        $labels = $args[[array]::IndexOf($args,'--fields') + 1] -split ','
        $script:requested = $labels
        if ($omitLast) { $labels = @($labels[0]) }
        $labels | ForEach-Object { @{label=$_.Substring(6);value='synthetic-pixi-test-value'} } | ConvertTo-Json
    }
}
try {
    Sync-CachedProfile $config @('database-staging','neon-staging') $directory
    if ($script:vaultReads -ne 1) { throw 'Staging profiles should share one vault read.' }
    if (($script:requested | Sort-Object) -join ',' -cne 'label=branch_id,label=project_id,label=runtime_database_url') {
        throw 'Sync requested unexpected fields.'
    }
    $previous = (Get-FileHash (Join-Path $directory 'database-staging.dpapi')).Hash
    $omitLast = $true
    $failed = $false
    try { Sync-CachedProfile $config @('database-staging','neon-staging') $directory } catch { $failed = $true }
    $omitLast = $false
    if (!$failed -or (Get-FileHash (Join-Path $directory 'database-staging.dpapi')).Hash -ne $previous) {
        throw 'Incomplete item should leave all selected profiles untouched.'
    }
    foreach ($providerProfile in 'neon-project','neon-staging') {
        Sync-CachedProfile $config $providerProfile $directory
    }
    $projectKeys = (Read-CachedProfile $config 'neon-project' $directory).values.Keys
    $stagingKeys = (Read-CachedProfile $config 'neon-staging' $directory).values.Keys
    if (($projectKeys -join ',') -cne 'NEON_API_KEY' -or ($stagingKeys | Sort-Object) -join ',' -cne 'NEON_BRANCH_ID,NEON_PROJECT_ID') {
        throw 'Project credential and staging target fields must have separate cache contracts.'
    }
    $probe = 'if ($env:NEON_API_KEY -ceq "synthetic-pixi-test-value" -and $env:NEON_BRANCH_ID -ceq "synthetic-pixi-test-value" -and $env:NEON_PROJECT_ID -ceq "synthetic-pixi-test-value") { exit 0 }; exit 2'
    if ((Invoke-CachedCommand $config @('neon-project','neon-staging') $directory 'pwsh' @('-NoProfile','-Command',$probe)) -ne 0) {
        throw 'Composed project and staging profiles did not reach child.'
    }
    foreach ($dbProfile in 'database-staging','database-production') {
        $before = $script:vaultReads
        Sync-CachedProfile $config $dbProfile $directory
        $values = (Read-CachedProfile $config $dbProfile $directory).values
        if ($script:vaultReads -ne $before + 1 -or $values.RUNTIME_DATABASE_URL -cne $values.DATABASE_URL) { throw 'Database alias mismatch or duplicate vault read.' }
    }
    foreach ($target in 'production','staging') {
        $before = $script:vaultReads
        $group = @($config.profiles.Keys -match "-$target$")
        Sync-CachedProfile $config $group $directory
        if ($group.Count -ne 6 -or $script:requested.Count -ne 11 -or $script:vaultReads -ne $before+1) {
            throw 'Expected a single grouped read of all 11 branch fields.'
        }
        foreach ($profile in $group) {
            $null = Read-CachedProfile $config $profile $directory
        }
    }
    foreach ($profile in 'database-production','storage-production') {
        $rejected = $false
        try { $null = Invoke-CachedCommand $config @('database-staging',$profile) $directory 'pwsh' @('-NoProfile','-Command','exit 0') }
        catch { $rejected = $_.Exception.Message -like 'Choose profiles from one environment*' }
        if (!$rejected) { throw 'Mixed staging/production profiles accepted.' }
    }
    $file = Join-Path $directory 'database-staging.dpapi'
    $hash = (Get-FileHash -LiteralPath $file).Hash
    if ([Text.Encoding]::UTF8.GetString([IO.File]::ReadAllBytes($file)).Contains('synthetic-pixi-test-value')) { throw 'Plaintext in snapshot.' }
    $previous = [Environment]::GetEnvironmentVariable('RUNTIME_DATABASE_URL')
    $check = 'if ($env:RUNTIME_DATABASE_URL -ceq "synthetic-pixi-test-value") { exit 17 }; exit 3'
    if ((Invoke-CachedCommand $config @('database-staging') $directory 'pwsh' @('-NoProfile','-Command',$check)) -ne 17) { throw 'Child injection or exit propagation failed.' }
    if ([Environment]::GetEnvironmentVariable('RUNTIME_DATABASE_URL') -cne $previous) { throw 'Parent environment changed.' }
    $failRead = $true
    $failed = $false
    try { Sync-CachedProfile $config 'database-staging' $directory } catch { $failed = $true }
    if (!$failed -or (Get-FileHash -LiteralPath $file).Hash -cne $hash) { throw 'Failed refresh lost the old cache.' }
    $config.profiles['database-staging'].item = 'Different item'
    $failed = $false
    try { $null = Read-CachedProfile $config 'database-staging' $directory } catch { $failed = $true }
    if (!$failed) { throw 'Changed contract accepted.' }
    Write-Output 'DPAPI, ACL, cache-only child, exit code, failed refresh and contract checks passed.'
} finally {
    if (Test-Path -LiteralPath $directory) {
        Assert-PrivateOperatorPath $directory
        foreach ($name in $config.profiles.Keys) {
            $file = Join-Path $directory "$name.dpapi"
            if (Test-Path -LiteralPath $file) { Remove-Item -LiteralPath $file -Force }
        }
        [IO.Directory]::Delete($directory)
    }
}
