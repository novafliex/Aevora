param(
  [string]$label = 'sample',
  [int]$seconds = 20,
  [int]$step = 5,
  [string]$out = ''
)
$ErrorActionPreference = 'Stop'
if (!$out) {
  $target = Join-Path (Split-Path $PSScriptRoot -Parent) 'target'
  New-Item -ItemType Directory -Force -Path $target | Out-Null
  $out = Join-Path $target "aevora-$label.csv"
}
function Sample {
  $all = Get-CimInstance Win32_Process -Property Name,ProcessId,ParentProcessId,KernelModeTime,UserModeTime,PrivatePageCount,WorkingSetSize,ReadTransferCount,WriteTransferCount,ThreadCount
  $tree = @($all | Where-Object Name -in 'seelen-ui.exe','slu-service.exe')
  do { $n = $tree.Count; $tree += @($all | Where-Object { $_.ParentProcessId -in $tree.ProcessId -and $_.ProcessId -notin $tree.ProcessId }) } while ($tree.Count -gt $n)
  $tree
}
$t = Get-Date; $last = Sample; $begin = Get-Date
if (!$last) { throw 'No Aevora processes found. Start Aevora first.' }
do {
  Start-Sleep -Seconds $step
  $cur = Sample; $end = Get-Date; $dt = ($end - $begin).TotalSeconds
  $cpu = 0; $r = 0; $wr = 0
  foreach ($x in $cur) {
    $y = $last | Where-Object ProcessId -eq $x.ProcessId
    if ($y) {
      $cpu += ($x.KernelModeTime - $y.KernelModeTime) + ($x.UserModeTime - $y.UserModeTime)
      $r += $x.ReadTransferCount - $y.ReadTransferCount
      $wr += $x.WriteTransferCount - $y.WriteTransferCount
    }
  }
  $gpu = Get-CimInstance Win32_PerfFormattedData_GPUPerformanceCounters_GPUEngine | Where-Object {
    $_.Name -match '^pid_(\d+)_' -and [int]$Matches[1] -in $cur.ProcessId
  } | Measure-Object UtilizationPercentage -Sum
  [pscustomobject]@{
    time = $end.ToString('s')
    elapsed = [math]::Round(($end - $t).TotalSeconds, 2)
    cpu = [math]::Round($cpu / 1e5 / $dt / [Environment]::ProcessorCount, 3)
    privateMB = [math]::Round(($cur | Measure-Object PrivatePageCount -Sum).Sum / 1MB, 1)
    workingSetMB = [math]::Round(($cur | Measure-Object WorkingSetSize -Sum).Sum / 1MB, 1)
    gpu = if ($gpu.Count) { $gpu.Sum } else { 0 }
    readKB = [int]($r / 1024 / $dt)
    writeKB = [int]($wr / 1024 / $dt)
    processes = $cur.Count
    threads = ($cur | Measure-Object ThreadCount -Sum).Sum
    root = ($cur | Where-Object Name -eq 'seelen-ui.exe' | Select-Object -First 1).ProcessId
  } | Export-Csv $out -Append -NoTypeInformation
  $last = $cur; $begin = $end
} while (($end - $t).TotalSeconds -lt $seconds)
Write-Host "Wrote samples to $out"
