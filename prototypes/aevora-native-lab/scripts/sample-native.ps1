param(
  [Parameter(Mandatory=$true)][int]$PrototypePid,
  [Parameter(Mandatory=$true)][string]$OutputFile,
  [int]$Seconds = 60,
  [int]$Step = 5
)

# Phase 3 native prototype sampler (read-only).
# Measures the prototype process tree and the full Aevora process tree with the
# same CPU/memory/perf-counter semantics as E:\Code\周末改动报告\性能版\sample.ps1.
# No working-set trimming, no process control, no configuration changes.

$ErrorActionPreference = 'Stop'
if (Test-Path -LiteralPath $OutputFile) { Remove-Item -LiteralPath $OutputFile -Force }

function Snapshot {
  $all = Get-CimInstance Win32_Process -Property Name,ProcessId,ParentProcessId,KernelModeTime,UserModeTime,PrivatePageCount,WorkingSetSize,ReadTransferCount,WriteTransferCount,ThreadCount,HandleCount
  return $all
}

function TreeOf($all, [int[]]$roots) {
  $tree = @($all | Where-Object { $_.ProcessId -in $roots })
  do {
    $n = $tree.Count
    $tree += @($all | Where-Object { $_.ParentProcessId -in $tree.ProcessId -and $_.ProcessId -notin $tree.ProcessId })
  } while ($tree.Count -gt $n)
  return $tree
}

function GpuSum($pids) {
  $gpu = Get-CimInstance Win32_PerfFormattedData_GPUPerformanceCounters_GPUEngine -ErrorAction SilentlyContinue |
    Where-Object { $_.Name -match '^pid_(\d+)_' -and [int]$Matches[1] -in $pids } |
    Measure-Object UtilizationPercentage -Sum
  if ($gpu.Count) { return [double]$gpu.Sum }
  return 0
}

$begin = Get-Date
$t0 = $begin
$last = Snapshot
$lastTime = $t0

do {
  Start-Sleep -Seconds $Step
  $cur = Snapshot
  $now = Get-Date
  $dt = ($now - $lastTime).TotalSeconds
  if ($dt -le 0) { $dt = $Step }

  $aevoraRoots = @($cur | Where-Object { $_.Name -in 'seelen-ui.exe','slu-service.exe' } | ForEach-Object { [int]$_.ProcessId })
  $protoTree = @(TreeOf $cur @($PrototypePid))
  $aevoraTree = @(TreeOf $cur $aevoraRoots)
  $allPids = @(@($protoTree | ForEach-Object ProcessId) + @($aevoraTree | ForEach-Object ProcessId) | Sort-Object -Unique)

  $protoCpu = 0.0; $protoRead = 0.0; $protoWrite = 0.0
  $aevoraCpu = 0.0
  foreach ($p in $protoTree) {
    $old = $last | Where-Object ProcessId -eq $p.ProcessId
    if ($old) {
      $protoCpu += ($p.KernelModeTime - $old.KernelModeTime) + ($p.UserModeTime - $old.UserModeTime)
      $protoRead += $p.ReadTransferCount - $old.ReadTransferCount
      $protoWrite += $p.WriteTransferCount - $old.WriteTransferCount
    }
  }
  foreach ($p in $aevoraTree) {
    $old = $last | Where-Object ProcessId -eq $p.ProcessId
    if ($old) { $aevoraCpu += ($p.KernelModeTime - $old.KernelModeTime) + ($p.UserModeTime - $old.UserModeTime) }
  }
  $cores = [Environment]::ProcessorCount

  $protoPriv = [math]::Round(($protoTree | Measure-Object PrivatePageCount -Sum).Sum / 1MB, 2)
  $protoWs = [math]::Round(($protoTree | Measure-Object WorkingSetSize -Sum).Sum / 1MB, 2)
  $aevoraPriv = [math]::Round(($aevoraTree | Measure-Object PrivatePageCount -Sum).Sum / 1MB, 2)

  [pscustomobject]@{
    time = $now.ToString('s')
    elapsed = [math]::Round(($now - $t0).TotalSeconds, 2)
    proto_pid = $PrototypePid
    proto_privateMB = $protoPriv
    proto_wsMB = $protoWs
    proto_cpu = [math]::Round($protoCpu / 1e5 / $dt / $cores, 4)
    proto_threads = ($protoTree | Measure-Object ThreadCount -Sum).Sum
    proto_handles = ($protoTree | Measure-Object HandleCount -Sum).Sum
    proto_readKB = [int]($protoRead / 1024 / $dt)
    proto_writeKB = [int]($protoWrite / 1024 / $dt)
    proto_gpu = GpuSum @($protoTree.ProcessId)
    aevora_privateMB = $aevoraPriv
    aevora_cpu = [math]::Round($aevoraCpu / 1e5 / $dt / $cores, 4)
    aevora_processes = $aevoraTree.Count
    aevora_threads = ($aevoraTree | Measure-Object ThreadCount -Sum).Sum
    aevora_gpu = GpuSum @($aevoraTree.ProcessId)
    all_privateMB = [math]::Round(($allPids | ForEach-Object { $id = $_; ($cur | Where-Object ProcessId -eq $id).PrivatePageCount } | Measure-Object -Sum).Sum / 1MB, 2)
  } | Export-Csv -LiteralPath $OutputFile -Append -NoTypeInformation -Encoding UTF8

  $last = $cur
  $lastTime = $now
} while (($now - $t0).TotalSeconds -lt $Seconds)

Write-Host "Sampled PID $PrototypePid for $([math]::Round(($now - $t0).TotalSeconds,1))s -> $OutputFile"
