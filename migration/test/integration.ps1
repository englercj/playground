#requires -Version 7.3
$ErrorActionPreference = 'Stop'
$tempRoot = [IO.Path]::GetFullPath([IO.Path]::GetTempPath()).TrimEnd([IO.Path]::DirectorySeparatorChar)
$name = 'pixi-migration-fixture-' + [guid]::NewGuid().ToString('N')
$dir = (New-Item -ItemType Directory -Path (Join-Path $tempRoot $name)).FullName
try {
    $dump = Join-Path $dir 'synthetic.sql'
    Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'synthetic.sql') -Destination $dump
    & (Join-Path $PSScriptRoot '../rehearse.ps1') -DumpPath $dump -DumpSha256 (Get-FileHash $dump).Hash
    $report = @(Get-ChildItem -Directory -LiteralPath $dir)
    if ($report.Count -ne 1) { throw 'Missing fixture receipt' }
    $receipt = Get-Content -Raw -LiteralPath (Join-Path $report[0].FullName 'receipt.json') | ConvertFrom-Json
    $inventory = Get-Content -Raw -LiteralPath (Join-Path $report[0].FullName 'inventory.json') | ConvertFrom-Json
    if ($receipt.decisions.source -ne 5 -or $receipt.decisions.skipped -ne 1 -or $receipt.decisions.skippedScripts -ne 1 -or
        $receipt.verified -ne 4 -or $receipt.totals.public -ne 2 -or $receipt.totals.unlisted -ne 2 -or
        $receipt.sourceSetSha256 -ne $receipt.targetSetSha256 -or $receipt.scriptRows -ne 3 -or
        $inventory.stats.oversized -ne 1 -or $inventory.stats.changedEncoding -ne 1 -or
        $inventory.orphanScripts.Count -ne 1 -or $inventory.orphanTags.Count -ne 2 -or $inventory.duplicateTags.Count -ne 1) {
        throw 'Fixture reconciliation failed'
    }
} finally {
    $target = (Resolve-Path -LiteralPath $dir).Path
    if ((Split-Path $target -Parent) -ne $tempRoot -or (Split-Path $target -Leaf) -ne $name) { throw 'Unexpected fixture cleanup path' }
    Remove-Item -LiteralPath $target -Recurse -Force
}
