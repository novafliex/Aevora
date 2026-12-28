# Synthetic smoke tests for the measurement logic; does not query or alter windows.
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'sample-helpers.ps1')
function AssertEqual($actual, $expected, [string]$label) {
  if ($actual -ne $expected) { throw "$label expected $expected, got $actual" }
}
$start = [datetime]'2026-12-27T00:00:00Z'
function ProcessFixture($id, $parent, $name, $cmd, $creation = $start, $cpu = 100) {
  [pscustomobject]@{ ProcessId = $id; ParentProcessId = $parent; Name = $name; CommandLine = $cmd; CreationDate = $creation;
    KernelModeTime = $cpu; UserModeTime = $cpu; ReadTransferCount = $cpu; WriteTransferCount = $cpu;
    HandleCount = 2; ThreadCount = 1; PrivatePageCount = 1048576; WorkingSetSize = 2097152 }
}
$processes = @(
  (ProcessFixture 10 1 'aevora.exe' 'aevora.exe'),
  (ProcessFixture 11 1 'aevora-service.exe' 'aevora-service.exe'),
  (ProcessFixture 12 10 'msedgewebview2.exe' 'msedgewebview2.exe --embedded-browser'),
  (ProcessFixture 13 12 'msedgewebview2.exe' 'msedgewebview2.exe --type=renderer'),
  (ProcessFixture 14 12 'msedgewebview2.exe' 'msedgewebview2.exe --type="gpu-process"'),
  (ProcessFixture 15 12 'msedgewebview2.exe' 'msedgewebview2.exe --type=utility'),
  (ProcessFixture 16 12 'msedgewebview2.exe' 'msedgewebview2.exe --type=crashpad-handler'),
  (ProcessFixture 17 12 'msedgewebview2.exe' $null),
  (ProcessFixture 18 11 'helper.exe' 'helper.exe'),
  (ProcessFixture 19 1 'msedgewebview2.exe' 'msedgewebview2.exe --type=renderer'),
  (ProcessFixture 20 12 'unrelated-old-child.exe' 'unrelated-old-child.exe' $start.AddSeconds(-10))
)
$tree = @(Get-AevoraProcessTree $processes)
AssertEqual $tree.Count 9 'complete tree excludes unrelated and pre-parent children'
AssertEqual (($tree.ProcessId | Sort-Object) -join ',') '10,11,12,13,14,15,16,17,18' 'process ids'
$priorTree = @(
  (ProcessFixture 10 1 'aevora.exe' 'root'),
  (ProcessFixture 12 10 'msedgewebview2.exe' 'browser'),
  (ProcessFixture 13 12 'msedgewebview2.exe' 'renderer'),
  (ProcessFixture 14 12 'msedgewebview2.exe' 'gpu')
)
$afterExit = @(
  (ProcessFixture 13 12 'msedgewebview2.exe' 'renderer'),
  (ProcessFixture 14 1 'other.exe' 'reused PID' $start.AddSeconds(2)),
  (ProcessFixture 21 13 'helper.exe' 'orphan descendant' $start.AddSeconds(3)),
  (ProcessFixture 99 1 'other.exe' 'unrelated')
)
$orphans = @(Get-AevoraProcessTree $afterExit $priorTree)
AssertEqual (($orphans.ProcessId | Sort-Object) -join ',') '13,21' 'retain exact live orphan and child, not recycled or unrelated PID'
$roles = Measure-AevoraRoleCounts $tree
AssertEqual $roles.webview 6 'WebView2 count'
foreach ($role in 'browser','renderer','gpu','utility','crashpad','unknown') { AssertEqual $roles[$role] 1 "role $role" }
$before = @((ProcessFixture 10 1 'aevora.exe' 'aevora.exe'),(ProcessFixture 12 10 'msedgewebview2.exe' 'original'),(ProcessFixture 99 10 'other.exe' 'old'))
$after = @((ProcessFixture 10 1 'aevora.exe' 'aevora.exe' $start 150), (ProcessFixture 12 10 'msedgewebview2.exe' 'new' $start.AddSeconds(2) 1), (ProcessFixture 42 10 'other.exe' 'new' $start 2))
$delta = Measure-AevoraProcessDeltas $before $after
AssertEqual $delta.cpu 100 'CPU excludes reused and new PIDs'
AssertEqual $delta.read 50 'read delta'
AssertEqual $delta.write 50 'write delta'
AssertEqual $delta.matched 1 'matched process count'
AssertEqual $delta.unmatched 2 'unmatched process count'
AssertEqual $delta.departed 2 'departed identities include recycled PID'
AssertEqual $delta.previousUnknown 0 'prior unknown identities'
AssertEqual $delta.complete $false 'PID churn marks deltas incomplete'
$exitOnly = Measure-AevoraProcessDeltas $before @((ProcessFixture 10 1 'aevora.exe' 'aevora.exe' $start 150))
AssertEqual $exitOnly.unmatched 0 'all remaining processes match'
AssertEqual $exitOnly.departed 2 'exited processes are explicitly counted'
AssertEqual $exitOnly.complete $false 'all remaining matched is not a complete delta'
$unknown = ProcessFixture 10 1 'aevora.exe' 'aevora.exe' $start 150
$unknown.KernelModeTime = $null
$missingCounter = Measure-AevoraProcessDeltas @($before[0]) @($unknown)
AssertEqual $missingCounter.matched 0 'missing counter is not zero'
AssertEqual $missingCounter.complete $false 'missing counter marks delta incomplete'
$priorUnknown = ProcessFixture 10 1 'aevora.exe' 'aevora.exe'
$priorUnknown.CreationDate = $null
$unknownIdentity = Measure-AevoraProcessDeltas @($priorUnknown) @($after[0])
AssertEqual $unknownIdentity.previousUnknown 1 'missing previous creation time reported'
AssertEqual $unknownIdentity.complete $false 'unknown prior identity marks delta incomplete'
Write-Output 'Aevora process sampler synthetic tests passed (tree, roles, PID reuse, CPU and I/O).'

# Verify that the actual entry point exports the synthetic values without
# querying Win32 or altering the machine. A missing GPU counter must stay blank.
function Get-CimInstance {
  param([string]$ClassName, [string[]]$Property)
  if ($ClassName -eq 'Win32_Process') { return $processes }
  throw 'Synthetic unavailable GPU counter'
}
$temp = Join-Path ([IO.Path]::GetTempPath()) ('aevora-sampler-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $temp | Out-Null
try {
  $csv = Join-Path $temp 'current.csv'
  & (Join-Path $PSScriptRoot 'sample.ps1') -seconds 1 -step 1 -out $csv
  $row = Import-Csv -LiteralPath $csv | Select-Object -First 1
  AssertEqual $row.processes '9' 'CSV process count'
  AssertEqual $row.handles '18' 'CSV handle count'
  AssertEqual $row.privateMB '9' 'CSV private MiB'
  AssertEqual $row.workingSetMB '18' 'CSV working set MiB'
  AssertEqual $row.webviewProcesses '6' 'CSV webview count'
  AssertEqual $row.webviewRenderer '1' 'CSV renderer count'
  AssertEqual $row.gpu '' 'CSV unknown GPU'
  AssertEqual $row.deltaComplete 'True' 'CSV stable delta complete'
  AssertEqual $row.departedProcesses '0' 'CSV no departed processes'
  # Available GPU counter class with no matching process counters is still unknown.
  function Get-CimInstance {
    param([string]$ClassName, [string[]]$Property)
    if ($ClassName -eq 'Win32_Process') { return $processes }
    return @([pscustomobject]@{Name='pid_9999_engtype_3D';UtilizationPercentage=12})
  }
  $processes[0].PrivatePageCount = $null
  $processes[0].ThreadCount = $null
  $partialCsv = Join-Path $temp 'partial.csv'
  & (Join-Path $PSScriptRoot 'sample.ps1') -seconds 1 -step 1 -out $partialCsv
  $partial = Import-Csv -LiteralPath $partialCsv | Select-Object -First 1
  AssertEqual $partial.gpu '' 'CSV no matching GPU counters is unknown'
  AssertEqual $partial.privateMB '' 'CSV partial memory sum is not presented as complete'
  AssertEqual $partial.threads '' 'CSV partial thread sum is not presented as complete'
  AssertEqual $partial.missingPrivateProcesses '1' 'CSV missing memory count'
  AssertEqual $partial.missingThreadProcesses '1' 'CSV missing thread count'
  AssertEqual $partial.workingSetMB '18' 'CSV independent available working set retained'
  function Get-CimInstance {
    param([string]$ClassName, [string[]]$Property)
    if ($ClassName -eq 'Win32_Process') { return $processes }
    return @([pscustomobject]@{Name='pid_14_engtype_3D';UtilizationPercentage=0})
  }
  $zeroCsv = Join-Path $temp 'zero.csv'
  & (Join-Path $PSScriptRoot 'sample.ps1') -seconds 1 -step 1 -out $zeroCsv
  $zero = Import-Csv -LiteralPath $zeroCsv | Select-Object -First 1
  AssertEqual $zero.gpu '0' 'CSV actual matching zero is not unknown'
  $old = Join-Path $temp 'old.csv'
  Set-Content -LiteralPath $old -Value '"time","privateMB"'
  $oldContents = Get-Content -Raw -LiteralPath $old
  $new = Resolve-AevoraSampleOutput $old $row $false
  if ($new -eq $old) { throw 'Changed CSV schema must not overwrite old CSV' }
  AssertEqual (Get-Content -Raw -LiteralPath $old) $oldContents 'old CSV preserved'
  $rejected = $false
  try { Resolve-AevoraSampleOutput $old $row $true | Out-Null } catch { $rejected = $_.Exception.Message -like '*Choose a new -out path*' }
  AssertEqual $rejected $true 'explicit incompatible CSV rejected'
} finally {
  Remove-Item -LiteralPath $temp -Recurse -Force
}
Write-Output 'Aevora process sampler entry-point CSV and schema tests passed.'
