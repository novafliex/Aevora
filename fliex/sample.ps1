param(
  [string]$label = 'sample',
  [ValidateRange(1,86400)][int]$seconds = 20,
  [ValidateRange(1,3600)][int]$step = 5,
  [string]$out = ''
)
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'sample-helpers.ps1')
$explicitOut = [bool]$out
$outputChecked = $false
if (!$out) {
  $target = Join-Path (Split-Path $PSScriptRoot -Parent) 'target'
  New-Item -ItemType Directory -Force -Path $target | Out-Null
  $out = Join-Path $target "aevora-$label.csv"
}
function Sample {
  $all = @(Get-CimInstance Win32_Process -Property Name,ProcessId,ParentProcessId,CreationDate,CommandLine,KernelModeTime,UserModeTime,PrivatePageCount,WorkingSetSize,ReadTransferCount,WriteTransferCount,ThreadCount,HandleCount)
  Get-AevoraProcessTree $all
}
$t = Get-Date; $last = @(Sample); $begin = Get-Date
if (!$last) { throw 'No Aevora processes found. Start Aevora first.' }
do {
  Start-Sleep -Seconds $step
  $cur = @(Sample); $end = Get-Date; $dt = ($end - $begin).TotalSeconds
  $delta = Measure-AevoraProcessDeltas $last $cur
  $roles = Measure-AevoraRoleCounts $cur
  # GPU counters are not available on every Windows installation. A blank
  # sample is unknown, not evidence of 0% utilization.
  $gpu = $null
  try {
    $gpu = Get-CimInstance Win32_PerfFormattedData_GPUPerformanceCounters_GPUEngine | Where-Object {
      $_.Name -match '^pid_(\d+)_' -and [int]$Matches[1] -in $cur.ProcessId
    } | Measure-Object UtilizationPercentage -Sum
  } catch {
    Write-Verbose 'GPU performance counters unavailable'
  }
  $row = [pscustomobject]@{
    time = $end.ToString('s')
    elapsed = [math]::Round(($end - $t).TotalSeconds, 2)
    cpu = if ($delta.matched) { [math]::Round($delta.cpu / 1e5 / $dt / [Environment]::ProcessorCount, 3) } else { $null }
    privateMB = [math]::Round(($cur | Measure-Object PrivatePageCount -Sum).Sum / 1MB, 1)
    workingSetMB = [math]::Round(($cur | Measure-Object WorkingSetSize -Sum).Sum / 1MB, 1)
    gpu = if ($null -ne $gpu) { if ($gpu.Count) { $gpu.Sum } else { 0 } } else { $null }
    readKB = if ($delta.matched) { [int]($delta.read / 1024 / $dt) } else { $null }
    writeKB = if ($delta.matched) { [int]($delta.write / 1024 / $dt) } else { $null }
    processes = $cur.Count
    threads = ($cur | Measure-Object ThreadCount -Sum).Sum
    root = ($cur | Where-Object Name -eq 'aevora.exe' | Select-Object -First 1).ProcessId
    handles = if (@($cur | Where-Object { $null -eq $_.HandleCount }).Count -eq 0) { ($cur | Measure-Object HandleCount -Sum).Sum } else { $null }
    webviewProcesses = $roles.webview
    webviewBrowser = $roles.browser
    webviewRenderer = $roles.renderer
    webviewGpu = $roles.gpu
    webviewUtility = $roles.utility
    webviewCrashpad = $roles.crashpad
    webviewUnknown = $roles.unknown
    matchedProcesses = $delta.matched
    unmatchedProcesses = $delta.unmatched
  }
  if (!$outputChecked) {
    $out = Resolve-AevoraSampleOutput $out $row $explicitOut
    $outputChecked = $true
  }
  $row | Export-Csv -LiteralPath $out -Append -NoTypeInformation
  $last = $cur; $begin = $end
} while (($end - $t).TotalSeconds -lt $seconds)
Write-Host "Wrote samples to $out"
