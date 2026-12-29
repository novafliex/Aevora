param(
    [string]$Label = 'snapshot',
    [string]$JsonOut = '',
    [string]$CsvOut = ''
)
$ErrorActionPreference = 'Stop'
$all = @(Get-CimInstance Win32_Process -Property Name,ProcessId,ParentProcessId,CreationDate,CommandLine,PrivatePageCount,WorkingSetSize,ThreadCount,HandleCount,KernelModeTime,UserModeTime)
$roots = @($all | Where-Object { $_.Name -in @('aevora.exe', 'aevora-service.exe') })
if ($roots.Count -eq 0) { throw 'No aevora.exe/aevora-service.exe process found' }
$ids = New-Object System.Collections.Generic.HashSet[int]
foreach ($r in $roots) { [void]$ids.Add([int]$r.ProcessId) }
$changed = $true
while ($changed) {
    $changed = $false
    foreach ($p in $all) {
        if ($ids.Contains([int]$p.ParentProcessId) -and -not $ids.Contains([int]$p.ProcessId)) {
            [void]$ids.Add([int]$p.ProcessId)
            $changed = $true
        }
    }
}
function Get-Role($p) {
    if ($p.Name -eq 'aevora.exe') { return 'aevora' }
    if ($p.Name -eq 'aevora-service.exe') { return 'service' }
    if ($p.Name -eq 'msedgewebview2.exe') {
        $cmd = [string]$p.CommandLine
        if ($cmd -match '--type=([a-zA-Z0-9-]+)') {
            $t = $Matches[1]
            if ($t -eq 'gpu-process') { return 'webview-gpu' }
            if ($t -eq 'crashpad-handler') { return 'webview-crashpad' }
            return "webview-$t"
        }
        return 'webview-browser'
    }
    return $p.Name
}
$items = foreach ($p in ($all | Where-Object { $ids.Contains([int]$_.ProcessId) })) {
    [pscustomobject]@{
        role = Get-Role $p
        name = $p.Name
        pid = [int]$p.ProcessId
        ppid = [int]$p.ParentProcessId
        threads = [int]$p.ThreadCount
        handles = [int]$p.HandleCount
        privateMB = [math]::Round($p.PrivatePageCount / 1MB, 2)
        workingSetMB = [math]::Round($p.WorkingSetSize / 1MB, 2)
        started = if ($p.CreationDate) { ([datetime]$p.CreationDate).ToString('o') } else { $null }
    }
}
$items = @($items | Sort-Object role, pid)
$webviews = @($items | Where-Object { $_.role -like 'webview-*' })
$summary = [ordered]@{
    label = $Label
    capturedAt = (Get-Date).ToString('o')
    processes = $items.Count
    threads = ($items | Measure-Object threads -Sum).Sum
    handles = ($items | Measure-Object handles -Sum).Sum
    privateMB = [math]::Round(($items | Measure-Object privateMB -Sum).Sum, 2)
    workingSetMB = [math]::Round(($items | Measure-Object workingSetMB -Sum).Sum, 2)
    webviewProcesses = $webviews.Count
    webviewBrowser = @($webviews | Where-Object role -eq 'webview-browser').Count
    webviewRenderer = @($webviews | Where-Object role -eq 'webview-renderer').Count
    webviewGpu = @($webviews | Where-Object role -eq 'webview-gpu').Count
    webviewUtility = @($webviews | Where-Object role -eq 'webview-utility').Count
    webviewCrashpad = @($webviews | Where-Object role -eq 'webview-crashpad').Count
    webviewOther = @($webviews | Where-Object { $_.role -notin @('webview-browser','webview-renderer','webview-gpu','webview-utility','webview-crashpad') }).Count
}
$result = [ordered]@{ summary = $summary; items = $items }
$json = $result | ConvertTo-Json -Depth 6
if ($JsonOut) { [System.IO.File]::WriteAllText($JsonOut, $json, (New-Object System.Text.UTF8Encoding $false)) }
if ($CsvOut) {
    $rows = foreach ($i in $items) {
        [pscustomobject]@{
            label = $Label; capturedAt = $summary.capturedAt; role = $i.role; pid = $i.pid; threads = $i.threads;
            handles = $i.handles; privateMB = $i.privateMB; workingSetMB = $i.workingSetMB; started = $i.started
        }
    }
    $rows | Export-Csv -Path $CsvOut -NoTypeInformation -Encoding UTF8
}
$summary | Format-List
$items | Select-Object role, pid, threads, handles, privateMB, workingSetMB | Format-Table -AutoSize
