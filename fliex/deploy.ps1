$ErrorActionPreference = 'Stop'
$runtime = 'D:\Software\Seelen UI-FLIEX'
$compiled = Join-Path $PSScriptRoot '..\target\release'
$taskName = 'Seelen UI Service'
$taskPath = '\Seelen\'
$task = Get-ScheduledTask -TaskName $taskName -TaskPath $taskPath
if ($task.Actions.Execute -ne (Join-Path $runtime 'slu-service.exe')) {
    throw 'The startup task has not yet been migrated to the fixed FLIEX directory.'
}

# Prepare and verify the new runtime before stopping the currently working desktop.
$runtime = (Resolve-Path -LiteralPath $runtime).Path
$stamp = Get-Date -Format 'yyyyMMddHHmmssfff'
$stage = Join-Path $runtime "deploy-stage-$stamp"
$backup = Join-Path $runtime "deploy-backup-$stamp"
$files = @('seelen-ui.exe','slu-service.exe','slu.exe','sluhk.dll','SHA256SUMS','SHA256SUMS.sig')
New-Item -ItemType Directory -Path $stage,$backup | Out-Null
foreach ($file in $files) {
    $source = Join-Path $compiled $file
    $target = Join-Path $stage $file
    Copy-Item -LiteralPath $source -Destination $target
    if ((Get-FileHash -LiteralPath $source).Hash -ne (Get-FileHash -LiteralPath $target).Hash) {
        throw "Staged runtime verification failed: $file"
    }
}
Copy-Item -LiteralPath (Join-Path $compiled 'static') -Destination $stage -Recurse

$entries = $files + 'static'
$installed = [System.Collections.Generic.List[string]]::new()
try {
    Stop-ScheduledTask -TaskName $taskName -TaskPath $taskPath
    $running = Get-Process seelen-ui -ErrorAction SilentlyContinue
    if ($running) {
        & (Join-Path (Split-Path $running[0].Path) 'slu.exe') quit
        for ($i = 0; $i -lt 30 -and (Get-Process seelen-ui -ErrorAction SilentlyContinue); $i++) {
            Start-Sleep -Milliseconds 500
        }
    }
    if (Get-Process seelen-ui -ErrorAction SilentlyContinue) { throw 'The previous desktop shell is still running.' }
    foreach ($entry in $entries) {
        $old = Join-Path $runtime $entry
        if (Test-Path -LiteralPath $old) {
            Move-Item -LiteralPath $old -Destination (Join-Path $backup $entry)
        }
        Move-Item -LiteralPath (Join-Path $stage $entry) -Destination $old
        $installed.Add($entry)
    }
    Start-ScheduledTask -TaskName $taskName -TaskPath $taskPath
    $exe = Join-Path $runtime 'seelen-ui.exe'
    for ($i = 0; $i -lt 30; $i++) {
        if (Get-Process seelen-ui -ErrorAction SilentlyContinue | Where-Object Path -EQ $exe) { break }
        Start-Sleep -Milliseconds 500
    }
    if (!(Get-Process seelen-ui -ErrorAction SilentlyContinue | Where-Object Path -EQ $exe)) {
        throw 'Updated FLIEX desktop failed to start.'
    }
} catch {
    Stop-ScheduledTask -TaskName $taskName -TaskPath $taskPath -ErrorAction SilentlyContinue
    foreach ($entry in $installed) {
        $current = Join-Path $runtime $entry
        if (Test-Path -LiteralPath $current) { Move-Item -LiteralPath $current -Destination (Join-Path $stage $entry) }
    }
    foreach ($entry in $entries) {
        $previous = Join-Path $backup $entry
        if (Test-Path -LiteralPath $previous) { Move-Item -LiteralPath $previous -Destination (Join-Path $runtime $entry) }
    }
    Start-ScheduledTask -TaskName $taskName -TaskPath $taskPath -ErrorAction SilentlyContinue
    throw
}
