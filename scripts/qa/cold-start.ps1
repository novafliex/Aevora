param(
    [string]$Label = 'cold',
    [int]$Seconds = 60,
    [string]$OutDir = 'D:\Software\Aevora\qa-evidence\final',
    [string]$Exe = 'D:\Software\Aevora Desktop\aevora.exe',
    [switch]$KeepRunning
)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$sample = Join-Path $root 'fliex\sample.ps1'
$cli = Join-Path (Split-Path -Parent $Exe) 'aevora-cli.exe'
$log = Join-Path $env:LOCALAPPDATA 'com.novafliex.aevora\logs\Aevora.log'
if (!(Test-Path $sample)) { throw "Missing sampler: $sample" }
New-Item -ItemType Directory -Force -Path $OutDir | Out-Null
$csv = Join-Path $OutDir "$Label-sample.csv"
$logOffset = if (Test-Path $log) { (Get-Item $log).Length } else { 0 }

if (Get-Process aevora -ErrorAction SilentlyContinue) {
    if (!$KeepRunning -and (Test-Path $cli)) { & $cli quit | Out-Null }
    for ($i = 0; $i -lt 40 -and (Get-Process aevora -ErrorAction Ignore); $i++) { Start-Sleep -Milliseconds 500 }
    if (Get-Process aevora -ErrorAction Ignore) { throw 'aevora is still running; stop it before cold-start measurement' }
    if (Test-Path $log) { $logOffset = (Get-Item $log).Length }
}

function Read-NewLog {
    if (!(Test-Path $log)) { return '' }
    $fs = [System.IO.File]::Open($log, 'Open', 'Read', 'ReadWrite')
    try {
        if ($fs.Length -le $logOffset) { return '' }
        $fs.Seek($logOffset, 'Begin') | Out-Null
        $sr = New-Object System.IO.StreamReader($fs, [System.Text.Encoding]::UTF8)
        return $sr.ReadToEnd()
    } finally { $fs.Dispose() }
}

$t0 = Get-Date
$proc = Start-Process -FilePath $Exe -WorkingDirectory (Split-Path -Parent $Exe) -WindowStyle Hidden -PassThru
$sampleProc = $null
$timings = [ordered]@{ label = $Label; startedAt = $t0.ToString('o'); exe = $Exe }
$seenReady = $false; $seenSwitch = $false; $shellBars = 0
$sampleStarted = $false
$deadline = $t0.AddSeconds(90)
while ((Get-Date) -lt $deadline) {
    $text = Read-NewLog
    if (!$sampleStarted) {
        $sampleProc = Start-Process powershell.exe -ArgumentList @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', $sample, '-label', $Label, '-seconds', $Seconds, '-step', '1', '-out', $csv) -WindowStyle Hidden -PassThru
        $sampleStarted = $true
    }
    if (!$seenReady -and $text -match 'Tauri Application is ready') {
        $seenReady = $true
        $timings.tauriReadyMs = [math]::Round(((Get-Date) - $t0).TotalMilliseconds)
        & $cli desktop aevora | Out-Null
        $timings.desktopSwitchIssuedMs = [math]::Round(((Get-Date) - $t0).TotalMilliseconds)
    }
    if ($text -match 'Desktop switched: Aevora') { $seenSwitch = $true }
    $shellBars = ([regex]::Matches($text, 'Registering as Shell Bar')).Count
    if ($seenReady -and $shellBars -ge 2) { break }
    Start-Sleep -Milliseconds 100
}
$timings.desktopActiveSeen = $seenSwitch
$timings.shellBarRegistrations = $shellBars
$timings.shellBarsRegisteredMs = if ($shellBars -ge 2) { [math]::Round(((Get-Date) - $t0).TotalMilliseconds) } else { $null }
$timings.processPid = $proc.Id
if ($sampleProc) { $sampleProc.WaitForExit() }
$timings.totalObservedMs = [math]::Round(((Get-Date) - $t0).TotalMilliseconds)
$timings.sampleCsv = $csv
$timings | ConvertTo-Json -Depth 4 | Tee-Object -FilePath (Join-Path $OutDir "$Label-timings.json")
