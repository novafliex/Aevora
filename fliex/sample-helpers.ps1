# Pure helpers shared by the Win32_Process sampler and synthetic tests.
# No raw command lines are exported: inspect only WebView2's process role.
function Get-AevoraProcessTree {
  param([object[]]$Processes, [object[]]$PreviousTree = @())
  # Keep previously observed descendants while their exact identities remain
  # alive, even if a root/browser exited. Otherwise an orphan renderer would
  # disappear from the numbers before it actually released its resources.
  $previousKeys = @{}
  foreach ($p in $PreviousTree) {
    $key = Get-AevoraProcessKey $p
    if ($key) { $previousKeys[[string]$p.ProcessId] = $key }
  }
  $tree = @($Processes | Where-Object {
    if ($_.Name -in 'aevora.exe','aevora-service.exe','aevora-cli.exe') {
      $true
    } elseif ($previousKeys.ContainsKey([string]$_.ProcessId)) {
      (Get-AevoraProcessKey $_) -eq $previousKeys[[string]$_.ProcessId]
    } else { $false }
  })
  do {
    $previousCount = $tree.Count
    $parents = @{}
    foreach ($p in $tree) { $parents[[string]$p.ProcessId] = $p }
    $tree += @($Processes | Where-Object {
      $parent = $parents[[string]$_.ParentProcessId]
      $parent -and !$parents.ContainsKey([string]$_.ProcessId) -and
        (!$parent.CreationDate -or !$_.CreationDate -or $parent.CreationDate -le $_.CreationDate)
    })
  } while ($tree.Count -gt $previousCount)
  $tree
}

function Get-AevoraWebViewRole {
  param($Process)
  if ($Process.Name -ne 'msedgewebview2.exe') { return 'other' }
  if (!$Process.CommandLine) { return 'unknown' }
  if ($Process.CommandLine -match '(?:^|\s)--type[=\s]+["'']?([^\s"'']+)') {
    switch ($Matches[1]) {
      'renderer' { return 'renderer' }
      'gpu-process' { return 'gpu' }
      'utility' { return 'utility' }
      'crashpad-handler' { return 'crashpad' }
      default { return 'unknown' }
    }
  }
  return 'browser'
}

function Get-AevoraProcessKey {
  param($Process)
  # A PID can be recycled between samples. If creation time is unavailable,
  # do not treat the process as the same instance for CPU or I/O deltas.
  if (!$Process.CreationDate) { return $null }
  return ('{0}:{1}' -f $Process.ProcessId, ([datetime]$Process.CreationDate).ToUniversalTime().Ticks)
}

function Measure-AevoraProcessDeltas {
  param([object[]]$Previous, [object[]]$Current)
  $byKey = @{}; $previousUnknown = 0
  foreach ($p in $Previous) {
    $key = Get-AevoraProcessKey $p
    if ($key) { $byKey[$key] = $p } else { $previousUnknown++ }
  }
  $currentKeys = @{}
  $cpu = [double]0; $read = [double]0; $write = [double]0; $matched = 0
  foreach ($p in $Current) {
    $key = Get-AevoraProcessKey $p
    if ($key) { $currentKeys[$key] = $true }
    if (!$key -or !$byKey.ContainsKey($key)) { continue }
    $last = $byKey[$key]
    # A missing counter is not zero; an incomplete process cannot contribute
    # to a trustworthy CPU/I/O delta.
    $valid = $true
    foreach ($field in 'KernelModeTime','UserModeTime','ReadTransferCount','WriteTransferCount') {
      if ($null -eq $last.$field -or $null -eq $p.$field -or $p.$field -lt $last.$field) {
        $valid = $false
        break
      }
    }
    if (!$valid) { continue }
    $cpu += ([double]$p.KernelModeTime - [double]$last.KernelModeTime) + ([double]$p.UserModeTime - [double]$last.UserModeTime)
    $read += [double]$p.ReadTransferCount - [double]$last.ReadTransferCount
    $write += [double]$p.WriteTransferCount - [double]$last.WriteTransferCount
    $matched++
  }
  # A process that exited during the interval may have used CPU/I/O before
  # exit even when every remaining process matched. Mark the delta incomplete.
  $departed = @($byKey.Keys | Where-Object { !$currentKeys.ContainsKey($_) }).Count
  $unmatched = $Current.Count - $matched
  [pscustomobject]@{
    cpu = $cpu; read = $read; write = $write; matched = $matched; unmatched = $unmatched
    departed = $departed; previousUnknown = $previousUnknown
    complete = ($unmatched -eq 0 -and $departed -eq 0 -and $previousUnknown -eq 0)
  }
}

function Measure-AevoraRoleCounts {
  param([object[]]$Processes)
  $counts = @{ webview = 0; browser = 0; renderer = 0; gpu = 0; utility = 0; crashpad = 0; unknown = 0 }
  foreach ($p in $Processes) {
    $role = Get-AevoraWebViewRole $p
    if ($role -eq 'other') { continue }
    $counts.webview++
    $counts[$role]++
  }
  $counts
}

# Never append a new schema to an older CSV, or overwrite prior measurements.
function Resolve-AevoraSampleOutput {
  param([string]$Path, $Row, [bool]$Explicit)
  if (!(Test-Path -LiteralPath $Path)) { return $Path }
  $header = Get-Content -LiteralPath $Path -TotalCount 1
  $expected = $Row | ConvertTo-Csv -NoTypeInformation | Select-Object -First 1
  if (!$header -or $header -eq $expected) { return $Path }
  if ($Explicit) { throw "CSV schema differs from the existing file: $Path. Choose a new -out path." }
  $directory = Split-Path -Parent $Path
  $name = [IO.Path]::GetFileNameWithoutExtension($Path)
  $stamp = (Get-Date).ToString('yyyyMMdd-HHmmss') + '-' + [guid]::NewGuid().ToString('N').Substring(0,8)
  $newPath = Join-Path $directory "$name-$stamp.csv"
  Write-Warning "Prior CSV retained. Writing the updated schema to $newPath"
  return $newPath
}
