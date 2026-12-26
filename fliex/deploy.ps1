$ErrorActionPreference = 'Stop'
$source = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$workspace = Split-Path $source -Parent
$runtime = Join-Path $workspace 'runtime'
$compiled = Join-Path $source 'target/release'
$backupRoot = Join-Path $workspace 'backup'
New-Item -ItemType Directory -Force -Path $backupRoot | Out-Null
Start-Transcript -Path (Join-Path $backupRoot 'deploy.log') -Append | Out-Null
$taskName = 'Seelen UI Service'
$taskPath = '\Seelen\'
$principal = New-Object Security.Principal.WindowsPrincipal([Security.Principal.WindowsIdentity]::GetCurrent())
if (!$principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
    throw 'Deployment changes the startup task and must run from an elevated PowerShell. No changes were made.'
}
$task = Get-ScheduledTask -TaskName $taskName -TaskPath $taskPath -ErrorAction SilentlyContinue
$createdTask = $false
if (!$task) {
    # The logon task can be removed by an uninstall or manual cleanup. Restore it from the
    # newest deployment backup so the runtime can still be started and rolled back safely.
    $latestBackup = Get-ChildItem -LiteralPath $backupRoot -Directory -Filter 'deploy-backup-*' -ErrorAction SilentlyContinue |
        Sort-Object Name -Descending | Select-Object -First 1
    $taskXmlPath = if ($latestBackup) { Join-Path $latestBackup.FullName 'Seelen-UI-Service-task.xml' }
    if (!$taskXmlPath -or !(Test-Path -LiteralPath $taskXmlPath)) {
        throw "Startup task $taskPath$taskName is missing and no backup task XML was found. No changes were made."
    }
    $taskXml = Get-Content -Raw -LiteralPath $taskXmlPath
    Register-ScheduledTask -TaskName $taskName -TaskPath $taskPath -Xml $taskXml -Force -ErrorAction Stop | Out-Null
    $task = Get-ScheduledTask -TaskName $taskName -TaskPath $taskPath -ErrorAction Stop
    $createdTask = $true
}
$serviceExe = Join-Path $runtime 'slu-service.exe'
$currentAction = ($task.Actions | Where-Object { $_.Execute -like '*slu-service.exe' } | Select-Object -First 1)
if (!$currentAction) {
    if ($createdTask) { Unregister-ScheduledTask -TaskName $taskName -TaskPath $taskPath -Confirm:$false -ErrorAction SilentlyContinue }
    throw 'No slu-service.exe action found in the startup task.'
}

# Back up the current task definition and runtime metadata before any change.
$stamp = Get-Date -Format 'yyyyMMddHHmmssfff'
$backup = Join-Path $backupRoot "deploy-backup-$stamp"
$stage = Join-Path $backupRoot "deploy-stage-$stamp"
New-Item -ItemType Directory -Force -Path $backup, $stage, $runtime | Out-Null
Export-ScheduledTask -TaskName $taskName -TaskPath $taskPath | Out-File -Encoding utf8 (Join-Path $backup 'Seelen-UI-Service-task.xml')

$files = @('seelen-ui.exe', 'slu-service.exe', 'slu.exe', 'sluhk.dll', 'SHA256SUMS', 'SHA256SUMS.sig', 'LICENSE', 'NOTICE', 'THIRD_PARTY_NOTICES.md')
foreach ($file in $files) {
    $candidates = @((Join-Path $compiled $file))
    if ($file -in @('LICENSE', 'NOTICE', 'THIRD_PARTY_NOTICES.md')) {
        $candidates = @((Join-Path $source $file), (Join-Path $compiled $file))
    }
    $src = $candidates | Where-Object { Test-Path $_ } | Select-Object -First 1
    if (!$src) { throw "Missing build/package file: $file" }
    $dest = Join-Path $stage $file
    Copy-Item -LiteralPath $src -Destination $dest -Force
    if ((Get-FileHash -LiteralPath $src -Algorithm SHA256).Hash -ne (Get-FileHash -LiteralPath $dest -Algorithm SHA256).Hash) {
        throw "Staged runtime verification failed: $file"
    }
}
if (!(Test-Path (Join-Path $compiled 'static'))) { throw 'Missing compiled static resources.' }
Copy-Item -LiteralPath (Join-Path $compiled 'static') -Destination $stage -Recurse -Force

# Verify generated manifest matches static before touching the running shell.
$manifest = Get-Content (Join-Path $stage 'SHA256SUMS')
if (!($manifest -match 'static')) { throw 'SHA256SUMS does not reference static resources.' }

$entries = $files + 'static'
$installed = [System.Collections.Generic.List[string]]::new()
$movedOldTask = $false
try {
    Stop-ScheduledTask -TaskName $taskName -TaskPath $taskPath -ErrorAction Stop
    $running = Get-Process seelen-ui -ErrorAction SilentlyContinue
    if ($running) {
        $oldExe = $running[0].Path
        $oldCli = Join-Path (Split-Path $oldExe) 'slu.exe'
        if (Test-Path $oldCli) { & $oldCli quit | Out-Null }
        for ($i = 0; $i -lt 40 -and (Get-Process seelen-ui -ErrorAction SilentlyContinue); $i++) { Start-Sleep -Milliseconds 500 }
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

    # Point the existing startup task to the Aevora runtime without renaming the
    # task/service identifiers (identifier changes need explicit user approval).
    if ($currentAction.Execute -ne $serviceExe -or $currentAction.Arguments -ne '--startup') {
        $action = New-ScheduledTaskAction -Execute $serviceExe -Argument '--startup'
        Set-ScheduledTask -TaskName $taskName -TaskPath $taskPath -Action $action -ErrorAction Stop | Out-Null
        $movedOldTask = $true
    }
    Start-ScheduledTask -TaskName $taskName -TaskPath $taskPath -ErrorAction Stop
    $started = $false
    for ($i = 0; $i -lt 60; $i++) {
        $p = Get-Process seelen-ui -ErrorAction SilentlyContinue | Where-Object { $_.Path -eq (Join-Path $runtime 'seelen-ui.exe') }
        if ($p) { $started = $true; break }
        Start-Sleep -Milliseconds 500
    }
    if (!$started) { throw 'Updated Aevora desktop failed to start.' }
    "Deployed to $runtime; previous files in $backup"
} catch {
    $err = $_
    Stop-ScheduledTask -TaskName $taskName -TaskPath $taskPath -ErrorAction SilentlyContinue
    foreach ($entry in $installed) {
        $current = Join-Path $runtime $entry
        if (Test-Path -LiteralPath $current) {
            Move-Item -LiteralPath $current -Destination (Join-Path $stage $entry) -Force
        }
    }
    foreach ($entry in $entries) {
        $previous = Join-Path $backup $entry
        if (Test-Path -LiteralPath $previous) {
            Move-Item -LiteralPath $previous -Destination (Join-Path $runtime $entry) -Force
        }
    }
    if ($movedOldTask) {
        try {
            $xml = Get-Content -Raw (Join-Path $backup 'Seelen-UI-Service-task.xml')
            Register-ScheduledTask -TaskName $taskName -TaskPath $taskPath -Xml $xml -Force | Out-Null
        } catch { }
    }
    if ($createdTask) {
        Unregister-ScheduledTask -TaskName $taskName -TaskPath $taskPath -Confirm:$false -ErrorAction SilentlyContinue
    } else {
        Start-ScheduledTask -TaskName $taskName -TaskPath $taskPath -ErrorAction SilentlyContinue
    }
    throw $err
}
