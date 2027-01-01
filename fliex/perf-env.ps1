# Captures the test environment for performance runs (OS, hardware, displays,
# WebView2 runtime, power state, git commit and Aevora binary hashes) to JSON.
# No personal paths or user names are needed beyond the executable location.
param(
  [string]$out = '',
  [string]$aevoraExe = ''
)
$ErrorActionPreference = 'Stop'
if (!$out) { $out = Join-Path (Split-Path $PSScriptRoot -Parent) 'target/aevora-perf-env.json' }
if (!$aevoraExe) {
  $aevoraExe = if ($env:AEVORA_EXE) { $env:AEVORA_EXE } else {
    (Get-Process -Name aevora -ErrorAction SilentlyContinue | Where-Object { $_.Path } | Select-Object -First 1).Path
  }
}

function Try-Get([scriptblock]$block) {
  try { & $block } catch { $null }
}

$os = Get-CimInstance Win32_OperatingSystem
$cpu = Get-CimInstance Win32_Processor | Select-Object -First 1
$cs = Get-CimInstance Win32_ComputerSystem
$gpus = @(Get-CimInstance Win32_VideoController | ForEach-Object {
  [pscustomobject]@{
    name = $_.Name
    driver = $_.DriverVersion
    resolution = if ($_.CurrentHorizontalResolution) { "$($_.CurrentHorizontalResolution)x$($_.CurrentVerticalResolution)@$($_.CurrentRefreshRate)" } else { $null }
  }
})
$screens = @(Try-Get {
  Add-Type -AssemblyName System.Windows.Forms
  [System.Windows.Forms.Screen]::AllScreens | ForEach-Object {
    [pscustomobject]@{
      device = $_.DeviceName
      primary = $_.Primary
      bounds = "$($_.Bounds.X),$($_.Bounds.Y) $($_.Bounds.Width)x$($_.Bounds.Height)"
    }
  }
})
$wv2 = Try-Get {
  foreach ($key in @(
      'HKLM:\SOFTWARE\WOW6432Node\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}',
      'HKLM:\SOFTWARE\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}',
      'HKCU:\SOFTWARE\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}')) {
    if (Test-Path $key) { $v = (Get-ItemProperty $key).pv; if ($v) { return $v } }
  }
  $null
}
$battery = Try-Get { (Get-CimInstance Win32_Battery | Select-Object -First 1).BatteryStatus }
$commit = Try-Get { (git -C (Split-Path $PSScriptRoot -Parent) rev-parse HEAD).Trim() }
$branch = Try-Get { (git -C (Split-Path $PSScriptRoot -Parent) rev-parse --abbrev-ref HEAD).Trim() }
$exeInfo = if ($aevoraExe -and (Test-Path -LiteralPath $aevoraExe)) {
  $file = Get-Item -LiteralPath $aevoraExe
  $version = Try-Get { $file.VersionInfo.ProductVersion }
  $hash = (Get-FileHash -LiteralPath $aevoraExe -Algorithm SHA256).Hash.ToLowerInvariant()
  [pscustomobject]@{ path = $file.FullName; version = $version; sha256 = $hash; length = $file.Length; lastWrite = $file.LastWriteTimeUtc.ToString('o') }
} else { $null }

$env = [pscustomobject]@{
  capturedAt = (Get-Date).ToUniversalTime().ToString('o')
  os = [pscustomobject]@{ caption = $os.Caption; version = $os.Version; build = $os.BuildNumber }
  cpu = [pscustomobject]@{ name = $cpu.Name; logicalProcessors = $cpu.NumberOfLogicalProcessors }
  memoryGB = [math]::Round($cs.TotalPhysicalMemory / 1GB, 1)
  gpus = $gpus
  screens = $screens
  power = [pscustomobject]@{ batteryStatus = $battery; powerPlan = (Try-Get { (powercfg /getactivescheme) -replace '.*\((.+)\).*', '$1' }) }
  webview2Runtime = $wv2
  git = [pscustomobject]@{ commit = $commit; branch = $branch }
  installedAevora = $exeInfo
  sampler = [pscustomobject]@{ file = $MyInvocation.MyCommand.Name; powershell = $PSVersionTable.PSVersion.ToString() }
}
$json = $env | ConvertTo-Json -Depth 6
New-Item -ItemType Directory -Force -Path (Split-Path -Parent $out) | Out-Null
$json | Out-File -LiteralPath $out -Encoding utf8
Write-Host "Wrote environment snapshot to $out"
