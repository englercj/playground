#requires -Version 7.3
[CmdletBinding(DefaultParameterSetName='Replace')]
param(
    [Parameter(Mandatory,ParameterSetName='Replace')][switch]$ReplaceStaging,
    [Parameter(Mandatory,ParameterSetName='Resume')][switch]$ResumeEmptyStaging,
    [Parameter(ParameterSetName='Replace')][ValidateRange(0,2147483647)][int]$ExpectedStagingUsers = 0,
    [Parameter(ParameterSetName='Replace')][ValidateRange(0,2147483647)][int]$ExpectedOwnedPlaygrounds = 0,
    [Parameter(Mandatory)][ValidatePattern('^\d+$')][string]$ChecksRun,
    [Parameter(Mandatory)][string]$DumpPath,
    [Parameter(Mandatory)][ValidatePattern('^[a-fA-F0-9]{64}$')][string]$DumpSha256
)
$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true
$repo = 'englercj/playground'
$ops = Join-Path $PSScriptRoot operator-secrets.ps1
$dump = (Resolve-Path -LiteralPath $DumpPath).Path
Push-Location (Join-Path $PSScriptRoot '..')
try {
    if (!$ReplaceStaging -and !$ResumeEmptyStaging) { throw 'Select a staging action' }
    if ([IO.Path]::GetRelativePath($PWD.Path,$dump) -notmatch '^\.\.([\\/]|$)' -or
        (Get-FileHash -LiteralPath $dump -Algorithm SHA256).Hash -ne $DumpSha256) { throw 'Expected verified off-repository dump' }
    if (git status --porcelain) { throw 'Use a clean checkout' }
    $sha = git rev-parse HEAD
    $run = gh api "repos/$repo/actions/runs/$ChecksRun" | ConvertFrom-Json
    if ($run.head_repository.full_name -ne $repo -or $run.head_branch -ne 'main' -or $run.head_sha -ne $sha -or
        $run.conclusion -ne 'success' -or $run.path -ne '.github/workflows/checks.yml' -or
        $run.event -notin 'push','workflow_dispatch') { throw 'Expected successful checks for this main commit' }
    function Assert-StagingTarget {
        if ((gh variable get STAGING_DATA_MODE --repo $repo --env staging) -cne 'migration') { throw 'Staging must be in migration mode' }
        if ((gh api "repos/$repo/commits/main" --jq .sha) -ne $sha) { throw 'Main moved' }
        if (gh run list --repo $repo --workflow staging.yml --limit 30 --json status --jq '.[] | select(.status != "completed")') {
            throw 'Staging deployment already pending'
        }
    }
    Assert-StagingTarget
    docker info --format '{{.ServerVersion}}'
    if (!$ResumeEmptyStaging -and (Test-Path release)) { throw 'Use a fresh checkout without an existing release directory' }
    if (!(Test-Path release)) { gh run download $ChecksRun --repo $repo --name playground-release --dir release }
    node scripts/release/verify.mjs
    $mode = if ($ResumeEmptyStaging) { '--resume-empty-staging' } else { '--replace-staging' }
    & $ops -Action Run -Profile neon-project -Command node -ArgumentList @('scripts/operator/reset-staging.mjs',$mode,$dump,$DumpSha256,"$ExpectedStagingUsers","$ExpectedOwnedPlaygrounds")
    if ($LASTEXITCODE -ne 0) { throw 'Reset or reconciliation failed. Do not deploy.' }
    Assert-StagingTarget
    $since = (Get-Date -AsUTC).AddSeconds(-3)
    $link = gh workflow run staging.yml --repo $repo --ref main -f "checks_run=$ChecksRun" -f scope=full
    Write-Host $link
    if ("$link" -match '/actions/runs/(\d+)') {
        $id = $Matches[1]
    } else {
        $id = $null
        for ($i = 0; $i -lt 12 -and !$id; $i++) {
            Start-Sleep -Seconds 5
            $jobs = @(gh run list --repo $repo --workflow staging.yml --commit $sha --limit 5 --json databaseId,createdAt | ConvertFrom-Json |
                Where-Object { [datetime]$_.createdAt -gt $since })
            if ($jobs.Count -eq 1) { $id = $jobs[0].databaseId }
        }
        if (!$id) { throw 'Verify the dispatched staging run manually before refreshing credentials' }
    }
    gh run watch $id --repo $repo --exit-status --interval 15
    $deployed = Invoke-RestMethod https://staging.pixiplayground.com/environment.json
    if ($deployed.release -ne $sha) { throw 'Unexpected active release' }
    & $ops -Action Run -Profile neon-project -Command node -ArgumentList @('scripts/operator/refresh-logins.mjs','--refresh-staging')
    if ($LASTEXITCODE -ne 0) { throw 'Refresh the staging vault entry before using cached bindings' }
    & $ops -Action Sync -Profile neon-staging,database-staging,migration-staging,storage-staging,auth-staging,endpoints-staging
} finally { Pop-Location }
