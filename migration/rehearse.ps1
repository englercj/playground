#requires -Version 7.3
[CmdletBinding()]
param(
    [Parameter(Mandatory)] [string] $DumpPath,
    [Parameter(Mandatory)] [ValidatePattern('^[0-9a-fA-F]{64}$')] [string] $DumpSha256,
    [switch] $InventoryOnly,
    [switch] $ReleaseCandidate,
    [switch] $StagingImport,
    [switch] $ProductionCutover
)
$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true
if (([int]$InventoryOnly.IsPresent + [int]$ReleaseCandidate.IsPresent + [int]$StagingImport.IsPresent + [int]$ProductionCutover.IsPresent) -gt 1) {
    throw 'Select only one inventory or import mode'
}
$hosted = $ProductionCutover -or $StagingImport
$dump = (Resolve-Path -LiteralPath $DumpPath).Path
if ((Get-FileHash -LiteralPath $dump -Algorithm SHA256).Hash -ne $DumpSha256) {
    throw 'Frozen dump SHA-256 differs from the supplied digest.'
}
$root = (Get-Item -LiteralPath $PSScriptRoot).Parent.FullName
$archive = Split-Path $dump -Parent
if ([IO.Path]::GetRelativePath($root, $archive) -notmatch '^\.\.([\\/]|$)') {
    throw 'Keep the dump and its rehearsal directory outside the checkout.'
}
$run = [guid]::NewGuid().ToString('N')
$report = Join-Path $archive "v2-$run"
$null = New-Item -ItemType Directory -Path $report
$sourceName = "pixi-import-mysql-$run"
$targetName = "pixi-import-pg-$run"
$mysqlImage = 'mysql@sha256:7dcddc01f13bab2f15cde676d44d01f61fc9f99fe7785e86196dfc07d358ae2b'
$pgImage = 'postgres@sha256:06cad38a5d9f5d24b4d83d86def30795d5e4b757fedbf5281172b576dedcd941'
$active = @()
$savedEnv = @{}
function Set-RunEnv($name, $value) {
    $savedEnv[$name] = [Environment]::GetEnvironmentVariable($name, 'Process')
    [Environment]::SetEnvironmentVariable($name, $value, 'Process')
}
function Wait-Database([string] $name, [string[]] $probe) {
    for ($i = 0; $i -lt 120; $i++) {
        $PSNativeCommandUseErrorActionPreference = $false
        docker exec $name @probe *> $null
        if ($LASTEXITCODE -eq 0) { return }
        Start-Sleep -Seconds 1
    }
    throw "Database startup timed out on $name"
}
$timer = [Diagnostics.Stopwatch]::StartNew()
Push-Location $root
try {
    $prefix = '.'
    if ($hosted -or $ReleaseCandidate) {
        node scripts/release/verify.mjs
        $prefix = 'release'
    }
    $cli = Join-Path $prefix 'migration/dist/import.mjs'
    $inputDigests = @{}
    if (-not $InventoryOnly) {
        foreach ($component in @('migration/dist/import.mjs','api/dist/migrate.js','api/dist/queries.js','api/dist/storage.js','api/dist/accounting.js')) {
            $inputDigests[$component] = (Get-FileHash -LiteralPath (Join-Path $prefix $component)).Hash.ToLowerInvariant()
        }
    }
    Set-RunEnv 'MYSQL_ROOT_PASSWORD' ([guid]::NewGuid().ToString('N'))
    $null = docker run --rm -d --name $sourceName -e MYSQL_ROOT_PASSWORD -e MYSQL_DATABASE=frozen -p 127.0.0.1::3306 --mount "type=bind,source=$dump,target=/frozen.sql,readonly" $mysqlImage
    $active += $sourceName
    if (-not $hosted -and -not $InventoryOnly) {
        Set-RunEnv 'POSTGRES_PASSWORD' ([guid]::NewGuid().ToString('N'))
        $null = docker run --rm -d --name $targetName -e POSTGRES_PASSWORD -e POSTGRES_DB=rehearsal -p 127.0.0.1::5432 $pgImage
        $active += $targetName
        Wait-Database $targetName @('pg_isready','-h','127.0.0.1','-U','postgres','-d','rehearsal')
        $targetPort = ((docker port $targetName 5432/tcp) -split ':')[-1]
        Set-RunEnv 'MIGRATION_DATABASE_URL' "postgresql://postgres:$($env:POSTGRES_PASSWORD)@127.0.0.1:$targetPort/rehearsal"
    }
    Wait-Database $sourceName @('sh','-c','MYSQL_PWD="$MYSQL_ROOT_PASSWORD" mysql --protocol=tcp --host=127.0.0.1 -uroot frozen -Nse "select 1"')
    # Suppress query text in potential diagnostics from the private SQL dump.
    docker exec $sourceName sh -c 'MYSQL_PWD="$MYSQL_ROOT_PASSWORD" mysql -uroot --binary-mode --max-allowed-packet=64M frozen < /frozen.sql 2>/dev/null'
    $restoreMs = $timer.ElapsedMilliseconds
    $sourcePort = ((docker port $sourceName 3306/tcp) -split ':')[-1]
    Set-RunEnv 'FROZEN_MYSQL_URL' "mysql://root:$($env:MYSQL_ROOT_PASSWORD)@127.0.0.1:$sourcePort/frozen"
    Set-RunEnv 'FROZEN_DUMP_PATH' $dump
    Set-RunEnv 'FROZEN_DUMP_SHA256' $DumpSha256
    Set-RunEnv 'MIGRATION_REPORT_DIR' $report
    if ($InventoryOnly) {
        node migration/src/cli.mjs inventory
    } elseif ($ProductionCutover) {
        node $cli cutover
    } elseif ($StagingImport) {
        node $cli staging
    } else {
        node $cli rehearse
    }
    @{
        elapsedMs = $timer.ElapsedMilliseconds; startAndRestoreMs = $restoreMs
        sourceImage = $mysqlImage; target = $(if ($ProductionCutover) { 'production' } elseif ($StagingImport) { 'staging' } elseif ($InventoryOnly) { 'inventory' } else { $pgImage })
        dumpSha256 = $DumpSha256; commit = (git rev-parse HEAD)
        workingTreeDirty = [bool](git status --porcelain --untracked-files=normal)
        artifactSha256 = $inputDigests
    } | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $report run.json)
    Write-Host "Restricted local report: $report"
} finally {
    foreach ($key in $savedEnv.Keys) {
        [Environment]::SetEnvironmentVariable($key, $savedEnv[$key], 'Process')
    }
    foreach ($name in $active) { docker stop --time 10 $name | Out-Null }
    Pop-Location
}
