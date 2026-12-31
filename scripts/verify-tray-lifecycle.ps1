#requires -Version 5.1
<#
.SYNOPSIS
  Aevora 托盘往返验收。先登录并打开目标应用，确认 × 是最小化到托盘，再启动本脚本。
  每轮依次操作所有列出的应用。回到终端按 Enter 确认全部唤起；任一失败按 F，提前结束按 Q。
  不注入点击、不切换焦点、不启动或结束进程。重复运行会替换指定的 Markdown 报告。
.EXAMPLE
  .\scripts\verify-tray-lifecycle.ps1
.EXAMPLE
  .\scripts\verify-tray-lifecycle.ps1 -ProcessNames Weixin,QQMusic,Codex -Rounds 20 -ReportPath .\scripts\tray-verify-report.md
.EXAMPLE
  .\scripts\verify-tray-lifecycle.ps1 -ProcessNames WeChat.exe -LogPath "$env:LOCALAPPDATA\com.novafliex.aevora\logs\Aevora.log" -RequireDecision
.NOTES
  Windows PowerShell 5.1 / PowerShell 7。LogPath 指向正在追加的 UTF-8 日志而非 .bak。
  读取每轮新增的 [dock.activation] 单行 JSON；旧版本没有此事件时只做人工和进程验收。
  默认跳过基线未运行的别名；显式指定的进程缺席算失败。多进程应用的子进程更替也会告警，
  新 PID 只是疑似多开，须复核。建议每次只测一个应用，期间不要执行无关 Dock 操作。
#>
[CmdletBinding()]
param(
    [Alias('ProcessName', 'TargetProcesses')]
    [string[]]$ProcessNames = @('Weixin', 'WeChat', 'QQMusic', 'Codex'),
    [ValidateRange(1, 10000)][int]$Rounds = 20,
    [string]$LogPath = "$env:LOCALAPPDATA\com.novafliex.aevora\logs\Aevora.log",
    [string]$ReportPath = (Join-Path $PSScriptRoot 'tray-verify-report.md'),
    [ValidateRange(250, 5000)][int]$SampleIntervalMs = 750,
    [switch]$RequireDecision
)

$ErrorActionPreference = 'Stop'
$explicitNames = $PSBoundParameters.ContainsKey('ProcessNames')
$names = @(($ProcessNames -split ',') | ForEach-Object { $_.Trim() -replace '\.exe$', '' } | Sort-Object -Unique)
if (!$names.Count -or ($names -match '[\\/:*?"<>|\x00-\x1f]' ) -or $names -contains '') {
    throw '请提供精确的进程名（可带 .exe），不要传路径或通配符。'
}
$LogPath = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($LogPath)
$ReportPath = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($ReportPath)
if ($ReportPath -eq $LogPath -or [IO.Path]::GetExtension($ReportPath) -ne '.md') {
    throw '报告必须是独立的 .md 文件，不能覆盖输入日志。'
}
$session = [Diagnostics.Process]::GetCurrentProcess().SessionId
$noLog = 'N/A（未检测到日志）'
$live = $false
try { $live = $Host.Name -eq 'ConsoleHost' -and ![Console]::IsInputRedirected } catch {}

function Warn([string]$Text) {
    Write-Host "[WARN] $Text" -ForegroundColor Yellow
}

function Get-Snapshot([string]$Name) {
    $ids = @()
    $login = @()
    [long]$bytes = 0
    [long]$handles = 0
    $valid = $true
    try {
        foreach ($proc in [Diagnostics.Process]::GetProcessesByName($Name)) {
            try {
                if ($proc.SessionId -ne $session) { continue }
                $ids += $proc.Id
                $bytes += $proc.WorkingSet64
                $handles += $proc.HandleCount
                # Only keep a signal, not potentially sensitive window titles or command lines.
                if ($proc.MainWindowTitle -match '登录|登陆|\b(?:sign|log)[ -]?in\b') { $login += $proc.Id }
            } catch { $valid = $false } finally { $proc.Dispose() }
        }
    } catch { $valid = $false }
    [pscustomobject]@{
        Ids = $ids; Login = $login; Count = $ids.Count; Valid = $valid
        MB = if ($valid) { [math]::Round($bytes / 1MB, 2) } else { 'N/A' }
        Handles = if ($valid) { $handles } else { 'N/A' }
    }
}

function Update-Samples($States) {
    foreach ($name in $States.Keys) {
        $s = $States[$name]
        $b = $s.Base
        $p = Get-Snapshot $name
        $s.Last = $p
        if (!$p.Valid -or !$b.Valid) {
            if (!$s.Bad) { Warn "$name 采样不完整，可能是权限不足或进程已退出。" }
            $s.Bad = $true
        } else {
            $s.PeakMB = [math]::Max([double]$s.PeakMB, [double]($p.MB - $b.MB))
            $s.PeakHandles = [math]::Max([long]$s.PeakHandles, [long]($p.Handles - $b.Handles))
        }
        if ($p.Count -gt $s.PeakCount) {
            $s.PeakCount = $p.Count
            Warn "$name 进程数增加：$($b.Count) → $($p.Count)，PID=$($p.Ids -join ',')"
        }
        foreach ($id in $p.Ids) {
            if ($id -notin $b.Ids -and $id -notin $s.NewIds) {
                $s.NewIds += $id
                Warn "$name 新 PID=$id，疑似多开、重启或子进程更替。"
            }
        }
        foreach ($id in $p.Login) {
            if ($id -notin $b.Login -and $id -notin $s.LoginIds) {
                $s.LoginIds += $id
                Warn "$name 疑似新登录窗口 PID=$id。"
            }
        }
    }
}

function Wait-Round($States) {
    if (!$live) {
        $answer = Read-Host 'Enter=全部唤起，F=失败，Q=结束（输入后回车）'
        if ($answer -eq 'Q') { return 'Q' }
        if ($null -eq $answer -or $answer -ne '') { return 'F' }
        return 'OK'
    }
    # Keep sampling while the operator is away from the console, without stealing focus.
    $timer = [Diagnostics.Stopwatch]::StartNew()
    while ($true) {
        if ($timer.ElapsedMilliseconds -ge $SampleIntervalMs) {
            Update-Samples $States
            $timer.Restart()
        }
        if ([Console]::KeyAvailable) {
            switch ([Console]::ReadKey($true).Key) {
                'Enter' { return 'OK' }
                'F' { return 'F' }
                'Q' { return 'Q' }
            }
        }
        Start-Sleep -Milliseconds 100
    }
}

# Bookmark the byte offset before prompting: never count historical launches as this round's.
function Get-LogMark {
    try {
        $file = Get-Item -LiteralPath $LogPath -ErrorAction Stop
        return @{ Offset = $file.Length; Created = $file.CreationTimeUtc }
    } catch [System.Management.Automation.ItemNotFoundException] { return $null }
    catch { return @{ Unreadable = $true } }
}

function Read-RoundLog($Mark) {
    $end = Get-LogMark
    if (!$end) { return @{ Status = $noLog } }
    if ($end.Unreadable -or $Mark.Unreadable) { return @{ Status = 'N/A（日志不可读）' } }
    $offset = 0L
    if ($Mark -and $end.Created -eq $Mark.Created -and $end.Offset -ge $Mark.Offset) {
        $offset = $Mark.Offset
    }
    $stream = $null
    $reader = $null
    try {
        $share = [IO.FileShare]::ReadWrite -bor [IO.FileShare]::Delete
        $stream = [IO.File]::Open($LogPath, 'Open', 'Read', $share)
        $stream.Position = $offset
        $reader = [IO.StreamReader]::new($stream, [Text.Encoding]::UTF8)
        $lines = @()
        while ($null -ne ($line = $reader.ReadLine())) {
            if ($line -match '\[dock\.activation\]|Failed to (?:show (?:a )?hidden window|reveal the hidden windows)|Sending icon action: LeftClick') {
                $lines += $line
            }
        }
        return @{ Status = 'N/A（无匹配决策）'; Lines = $lines }
    } catch { return @{ Status = 'N/A（日志不可读）' } }
    finally {
        if ($reader) { $reader.Dispose() }
        if ($stream) { $stream.Dispose() }
    }
}

function Add-Decisions($Log, $States) {
    foreach ($line in $Log.Lines) {
        if ($line -notmatch '\[dock\.activation\]\s*(\{.*\})\s*$') {
            # Legacy traces do not establish a launch decision or even a unique target.
            if ($line -match 'Sending icon action: LeftClick') { $Log.Clicks++ }
            elseif ($line -match 'Failed to (show|reveal)') { $Log.Errors++ }
            else { $Log.Unmatched++ }
            continue
        }
        try { $event = ConvertFrom-Json -InputObject $Matches[1] -ErrorAction Stop }
        catch { $Log.Unmatched++; continue }
        $exe = ([string]$event.exe -split '[\\/]')[-1] -replace '\.exe$', ''
        if (!$exe -and $event.pid) {
            $owners = @($States.Keys | Where-Object {
                $event.pid -in $States[$_].Base.Ids -or $event.pid -in $States[$_].NewIds
            })
            if ($owners.Count -eq 1) { $exe = $owners[0] }
        }
        if (!$exe) { $Log.Unmatched++; continue }
        if (!$States.Contains($exe)) { continue }
        $s = $States[$exe]
        $branch = [string]$event.branch -replace '[^a-zA-Z0-9_.:-]', ''
        if (!$branch) { $branch = '?' }
        $fields = @($branch)
        foreach ($key in 'pid', 'hwnd', 'elapsedMs') {
            if ([string]$event.$key -match '^(?:0x[0-9a-f]+|\d+(?:\.\d+)?)$') { $fields += "$key=$($event.$key)" }
        }
        if ($event.fallbackBlocked -is [bool]) {
            $s.Blocked += $event.fallbackBlocked
            $fields += "blocked=$($event.fallbackBlocked)"
        }
        if ($event.nativeLaunch -is [bool]) {
            $s.Native += $event.nativeLaunch
            $fields += "native=$($event.nativeLaunch)"
            if ($event.nativeLaunch) { Warn "$exe 日志记录了原生启动调用：$branch" }
        }
        $s.Events += ($fields -join ' ')
    }
}

$started = Get-Date
$report = [Collections.Generic.List[string]]::new()
$report.Add('# Aevora 托盘唤起验收')
$report.Add('')
$report.Add("开始：$($started.ToString('yyyy-MM-dd HH:mm:ss'))；计划 $Rounds 轮；会话 $session；要求决策日志：$RequireDecision。")
$report.Add('')
$report.Add('| 进程 | 基线 PID | 进程数 | 工作集 MB | 句柄数 | 范围 |')
$report.Add('|---|---|---:|---:|---:|---|')
$states = [ordered]@{}
foreach ($name in $names) {
    $base = Get-Snapshot $name
    $include = $explicitNames -or $base.Count -gt 0 -or !$base.Valid
    $scope = if ($include) { '验收' } else { '未运行，仅监测新增' }
    $report.Add("| $name | $($base.Ids -join ',') | $($base.Count) | $($base.MB) | $($base.Handles) | $scope |")
    $states[$name] = @{ Base = $base; Include = $include; PeakMB = 0.0; PeakHandles = 0L }
}
$targets = @($names | Where-Object { $states[$_].Include })
Write-Host ($report -join "`n")
if (!$targets.Count) { Warn '未检测到运行中的目标。请先打开并登录，然后重测；本次不计通过。' }
if (!(Get-LogMark)) { Warn "$noLog：$LogPath；仍可进行人工及进程验收。" }
$mode = if ($live) { "等待期间每 $SampleIntervalMs ms 采样，结束再采样" } else { '非交互控制台，仅在每轮确认后采样' }
Write-Host $mode
$report.Add('')
$report.Add("$mode。变化与峰值均对比初始基线；多开为疑似，子进程更替也需复核。")
$report.Add('')
$report.Add('| 轮 | 进程 | 数量 基线→结束/峰值 | 工作集 MB (Δ) | 句柄 (Δ) | 疑似多开 / 新 PID | 拦截冷启动回退 | 原生启动 | 决策 / 诊断 | 结果 |')
$report.Add('|---:|---|---|---|---|---|---|---|---|---|')
$completed = $passed = $covered = $coldRounds = 0
for ($round = 1; $round -le $Rounds -and $targets.Count; $round++) {
    foreach ($s in $states.Values) {
        $s.NewIds = @(); $s.LoginIds = @(); $s.PeakCount = $s.Base.Count; $s.Bad = $false
        $s.Events = @(); $s.Native = @(); $s.Blocked = @()
    }
    $mark = Get-LogMark
    Write-Host "`n[$round/$Rounds] $($targets -join '、')：逐个点 × 关进托盘 → 点 Dock 唤起。全部正常按 Enter；失败按 F；结束按 Q。" -ForegroundColor Cyan
    $answer = Wait-Round $states
    if ($answer -eq 'Q') { break }
    Update-Samples $states
    $log = Read-RoundLog $mark
    Add-Decisions $log $states
    $ok = $answer -eq 'OK'
    $hasLog = !$log.Unmatched
    $cold = $false
    foreach ($name in $names) {
        $s = $states[$name]
        $b = $s.Base
        $p = $s.Last
        if (!$s.Include -and !$s.NewIds.Count -and !$s.Bad -and !$s.Events.Count) { continue }
        $issues = @()
        if ($answer -ne 'OK') { $issues += '人工报告本轮唤起失败' }
        if (!$b.Count) { $issues += '基线缺席' }
        if (!$p.Count) { $issues += '进程已退出或未启动' }
        if ($s.Bad) { $issues += '采样不完整' }
        $multi = '否'
        if ($s.NewIds.Count -or $s.LoginIds.Count -or $s.PeakCount -gt $b.Count) {
            $multi = "疑似；新增 $($s.NewIds -join ',')"
            if ($s.LoginIds.Count) { $multi += " 登录 $($s.LoginIds -join ',')" }
            $issues += '复核 PID'
        }
        $blocked = $native = $detail = $log.Status
        if ($s.Events.Count) {
            $detail = $s.Events -join '<br>'
            $blocked = if ($s.Blocked -contains $false) { '否' } elseif ($s.Blocked.Count -eq $s.Events.Count) { '是' } else { 'N/A' }
            $native = if ($s.Native -contains $true) { '是' } elseif ($s.Native.Count -eq $s.Events.Count) { '否' } else { 'N/A' }
        }
        if ($native -eq '是') { $cold = $true; $issues += '异常冷启动调用' }
        if ($native -like 'N/A*' -or $blocked -like 'N/A*' -or $log.Unmatched) {
            $hasLog = $false
            if ($RequireDecision) { $issues += '决策证据不足' }
        }
        $mem = $handles = 'N/A'
        if ($b.Valid -and $p.Valid) {
            $mem = '{0:F2} ({1:+0.00;-0.00;0})' -f $p.MB, ($p.MB - $b.MB)
            $handles = '{0} ({1:+0;-0;0})' -f $p.Handles, ($p.Handles - $b.Handles)
        }
        $result = 'PASS'
        if ($issues.Count) { $result = 'FAIL'; $ok = $false; $detail += '<br>' + ($issues -join '；') }
        $count = "$($b.Count)→$($p.Count)/$($s.PeakCount)"
        $report.Add("| $round | $name | $count | $mem | $handles | $multi | $blocked | $native | $detail | $result |")
        Write-Host "$name $count  MB=$mem  句柄=$handles  拦截=$blocked  原生启动=$native  $result"
    }
    if ($log.Unmatched -or $log.Clicks -or $log.Errors) {
        $report.Add("| $round | 未归属 | — | — | — | — | N/A | N/A | 旧版左击=$([int]$log.Clicks)，显示错误=$([int]$log.Errors)，无法解析或归属=$([int]$log.Unmatched) | 复核 |")
    }
    $completed++
    if ($hasLog) { $covered++ }
    if ($cold) { $coldRounds++ }
    if ($ok) { $passed++ }
}

$rate = if ($completed) { '{0:F1}%' -f (100 * $passed / $completed) } else { 'N/A' }
$fallback = if ($coldRounds) { "是（$coldRounds 轮）" } elseif ($completed -and $covered -eq $completed) { '未观察到' } else { 'N/A（决策证据不完整）' }
$report.Add('')
$report.Add('## 汇总')
$report.Add('')
$report.Add("- 已完成 $completed/$Rounds 轮；通过 $passed 轮；通过率 $rate；决策字段完整 $covered 轮；异常冷启动回退：$fallback。")
if ($completed -lt $Rounds) { $report.Add('- **未完成计划轮数，不得作为完整验收。**') }
foreach ($name in $names) {
    $s = $states[$name]
    if (!$s.Include) { continue }
    if (!$completed -or !$s.Base.Valid) { $report.Add("- $name 峰值：N/A"); continue }
    $report.Add(('- {0} 最大内存增量 {1:F2} MB；最大句柄增量 {2}。' -f $name, $s.PeakMB, $s.PeakHandles))
}
$report.Add('- 每轮须人工确认全部唤起，目标存活且无新增 PID、疑似登录、采样错误或已记录的原生启动调用。任一失败则整轮 FAIL。')
$report.Add('- 缺日志时 PASS 仅表示人工与进程检查通过；-RequireDecision 还要求每个目标有完整决策字段。nativeLaunch=true 表示调用，不代表登录成功。短于采样间隔的进程可能漏检。')
$text = $report -join [Environment]::NewLine
Write-Host "`n$text"
[void][IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($ReportPath))
Set-Content -LiteralPath $ReportPath -Value $text -Encoding UTF8
Write-Host "`n报告：$ReportPath"
