# Windows DPAPI cache. The ACL helpers follow Topload's operator cache contract.
# Refuse junctions/symlinks before writing credentials or removing cache files.
function Assert-OperatorPath {
    param([string]$Path)
    $current = [IO.Path]::GetFullPath($Path)
    while ($current) {
        if ((Test-Path -LiteralPath $current) -and
            ((Get-Item -LiteralPath $current -Force).Attributes -band [IO.FileAttributes]::ReparsePoint)) {
            throw 'Operator secret paths must not contain reparse points.'
        }
        $current = Split-Path -Parent $current
    }
}

function Assert-PrivateOperatorPath {
    param([string]$Path)
    Assert-OperatorPath $Path
    $acl = Get-Acl -LiteralPath $Path
    $sid = [Security.Principal.WindowsIdentity]::GetCurrent().User
    if ($acl.GetOwner([Security.Principal.SecurityIdentifier]) -ne $sid) { throw 'Operator secret path has an unexpected owner.' }
    foreach ($rule in $acl.GetAccessRules($true, $true, [Security.Principal.SecurityIdentifier])) {
        if ($rule.AccessControlType -eq 'Allow' -and $rule.IdentityReference -ne $sid) {
            throw 'Operator secret path grants access to another identity.'
        }
    }
}

function Initialize-PrivateOperatorDirectory {
    param([string]$Path)
    if (!$IsWindows) { throw 'The encrypted operator cache requires Windows.' }
    Assert-OperatorPath $Path
    if (Test-Path -LiteralPath $Path) { Assert-PrivateOperatorPath $Path; return }
    $sid = [Security.Principal.WindowsIdentity]::GetCurrent().User
    $acl = [Security.AccessControl.DirectorySecurity]::new()
    $acl.SetOwner($sid)
    $acl.SetAccessRuleProtection($true, $false)
    $acl.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new($sid, 'FullControl', 'ContainerInherit,ObjectInherit', 'None', 'Allow'))
    $directory = [IO.DirectoryInfo]::new([IO.Path]::GetFullPath($Path))
    [IO.FileSystemAclExtensions]::Create($directory, $acl)
    Assert-PrivateOperatorPath $Path
}

function Get-ProfileContractHash($Config, $Name) {
    $contract = @($Config.account, $Config.vault, $Name, $Config.profiles[$Name]) | ConvertTo-Json -Compress -Depth 6
    [Convert]::ToHexString([Security.Cryptography.SHA256]::HashData([Text.Encoding]::UTF8.GetBytes($contract)))
}

function Sync-CachedProfile($Config, [string[]]$Names, $Directory) {
    # A reset rotates several fields on one item. Request only the selected fields once.
    $items = @{}
    foreach ($name in $Names) {
        $spec = $Config.profiles[$name]
        if (!$items.ContainsKey($spec.item)) { $items[$spec.item] = @{} }
        foreach ($label in $spec.fields.Values) { $items[$spec.item][$label] = $null }
    }
    foreach ($item in $items.Keys) {
        $values = $items[$item]
        $fields = ($values.Keys | ForEach-Object { "label=$_" }) -join ','
        try {
            $raw = & op item get $item --vault $Config.vault --account $Config.account --fields $fields --format json --reveal 2>$null
            if ($LASTEXITCODE -ne 0) { throw 'Read failed' }
            $rows = $raw | ConvertFrom-Json -AsHashtable
            foreach ($row in $rows) {
                if (!$values.ContainsKey($row.label) -or $null -ne $values[$row.label]) { throw 'Unexpected field' }
                $values[$row.label] = $row.value
            }
        } catch { throw "Could not read the requested fields from $item. Existing cache retained." }
        foreach ($label in $values.Keys) {
            $value = $values[$label]
            if ($value -isnot [string] -or [string]::IsNullOrWhiteSpace($value) -or $value -match '[\r\n]') {
                throw "Missing or unreadable single-line field $item/$label. Existing cache retained."
            }
        }
    }
    foreach ($name in $Names) {
        $spec = $Config.profiles[$name]
        $values = [ordered]@{}
        foreach ($entry in $spec.fields.GetEnumerator()) { $values[$entry.Key] = $items[$spec.item][$entry.Value] }
        Write-CachedProfile $Config $name $Directory $values
    }
}

function Write-CachedProfile($Config, $Name, $Directory, $Values) {
    $record = @{
        contract = Get-ProfileContractHash $Config $Name
        synced = [DateTimeOffset]::UtcNow.ToString('o')
        values = $values
    }
    $path = Join-Path $Directory "$Name.dpapi"
    Initialize-PrivateOperatorDirectory $Directory
    if (Test-Path -LiteralPath $path) { Assert-PrivateOperatorPath $path }
    $pending = Join-Path $Directory ([guid]::NewGuid().ToString('N') + '.pending')
    $bytes = [Text.Encoding]::UTF8.GetBytes(($record | ConvertTo-Json -Compress -Depth 5))
    try {
        $cipher = [Security.Cryptography.ProtectedData]::Protect($bytes, $null, 'CurrentUser')
        [IO.File]::WriteAllBytes($pending, $cipher)
        Assert-PrivateOperatorPath $pending
        [IO.File]::Move($pending, $path, $true)
    } finally {
        [Array]::Clear($bytes, 0, $bytes.Length)
        if (Test-Path -LiteralPath $pending) { Remove-Item -LiteralPath $pending -Force }
    }
}

function Read-CachedProfile($Config, $Name, $Directory) {
    $path = Join-Path $Directory "$Name.dpapi"
    if (!(Test-Path -LiteralPath $path)) { throw "Missing cache for $Name. Use attended Sync for that profile." }
    Assert-PrivateOperatorPath $Directory
    Assert-PrivateOperatorPath $path
    $bytes = $null
    try {
        $bytes = [Security.Cryptography.ProtectedData]::Unprotect([IO.File]::ReadAllBytes($path), $null, 'CurrentUser')
        $record = [Text.Encoding]::UTF8.GetString($bytes) | ConvertFrom-Json -AsHashtable
        if ($record.contract -cne (Get-ProfileContractHash $Config $Name)) { throw 'Changed field contract.' }
        foreach ($key in $Config.profiles[$Name].fields.Keys) {
            if ([string]::IsNullOrWhiteSpace($record.values[$key])) { throw 'Missing field.' }
        }
        return $record
    } catch { throw "Invalid cache for $Name. Use attended Sync to refresh it." }
    finally { if ($null -ne $bytes) { [Array]::Clear($bytes, 0, $bytes.Length) } }
}

function Invoke-CachedCommand($Config, [string[]]$Names, $Directory, [string]$Command, [string[]]$Arguments) {
    if (($Names -match '-production$') -and ($Names -match '-staging$')) {
        throw 'Choose profiles from one environment per command.'
    }
    $start = [Diagnostics.ProcessStartInfo]::new()
    $start.FileName = (Get-Command $Command -CommandType Application -ErrorAction Stop | Select-Object -First 1).Source
    $start.WorkingDirectory = $PWD.ProviderPath
    $start.UseShellExecute = $false
    foreach ($argument in $Arguments) { $start.ArgumentList.Add($argument) }
    $targets = @{}
    foreach ($name in $Names) {
        $record = Read-CachedProfile $Config $name $Directory
        foreach ($key in $Config.profiles[$name].fields.Keys) {
            if ($targets.ContainsKey($key)) { throw "Selected profiles both supply $key. Choose one environment." }
            $targets[$key] = $name
            $start.Environment[$key] = $record.values[$key]
        }
    }
    $process = [Diagnostics.Process]::Start($start)
    try { $process.WaitForExit(); return $process.ExitCode } finally { $process.Dispose() }
}
