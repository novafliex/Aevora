param(
    [Parameter(Mandatory=$true)][int]$PrototypePid,
    [Parameter(Mandatory=$true)][string]$OutputFile,
    [int]$Seconds=300,
    [int]$Step=5
)
$ErrorActionPreference='Stop'
$previous=@{}
$started=Get-Date
function Get-ProcessSnapshot {
    $all=@(Get-CimInstance Win32_Process -Property Name,ProcessId,ParentProcessId,ExecutablePath,KernelModeTime,UserModeTime,PrivatePageCount,WorkingSetSize,ThreadCount,HandleCount,ReadTransferCount,WriteTransferCount)
    $aevoraRoots=@($all | Where-Object { $_.Name -eq 'seelen-ui.exe' -or $_.Name -eq 'slu-service.exe' })
    $prototypeRoots=@($all | Where-Object ProcessId -eq $PrototypePid)
    $sets=@{ Aevora=$aevoraRoots; Shelf=$prototypeRoots }
    $privateWorkingSet=@{}
    foreach($p in (Get-CimInstance Win32_PerfFormattedData_PerfProc_Process -ErrorAction SilentlyContinue)){
        if($null -ne $p.WorkingSetPrivate) { $privateWorkingSet[[int]$p.IDProcess]=[double]$p.WorkingSetPrivate }
    }
    $gpuEngines=@(Get-CimInstance Win32_PerfFormattedData_GPUPerformanceCounters_GPUEngine -ErrorAction SilentlyContinue)
    foreach($label in @('Aevora','Shelf')){
        $tree=@($sets[$label])
        do {
            $count=$tree.Count
            $tree+=@($all | Where-Object { $_.ParentProcessId -in $tree.ProcessId -and $_.ProcessId -notin $tree.ProcessId })
        } while($tree.Count -gt $count)
        if(!$tree.Count){continue}
        $cpu=0.0; $read=0.0; $write=0.0
        $now=Get-Date
        foreach($p in $tree){
            $processKey="$label/$($p.ProcessId)"
            $old=$previous[$processKey]
            if($old){
                $duration=($now-$old.Time).TotalSeconds
                if($duration -gt 0){
                    $cpu += (([double]($p.KernelModeTime)+[double]($p.UserModeTime))-$old.Cpu100ns)/100000/$duration/[Environment]::ProcessorCount
                    $read += ([double]$p.ReadTransferCount-$old.Read)/1024/$duration
                    $write += ([double]$p.WriteTransferCount-$old.Write)/1024/$duration
                }
            }
            $previous[$processKey]=@{Time=$now;Cpu100ns=([double]$p.KernelModeTime+[double]$p.UserModeTime);Read=[double]$p.ReadTransferCount;Write=[double]$p.WriteTransferCount}
        }
        $gpu=$gpuEngines | Where-Object {$_.Name -match '^pid_(\d+)_' -and [int]$Matches[1] -in $tree.ProcessId} | Measure-Object UtilizationPercentage -Sum
        $privateWs=0.0;$privateWsAvailable=$true
        foreach($p in $tree){if($privateWorkingSet.ContainsKey([int]$p.ProcessId)){$privateWs+=$privateWorkingSet[[int]$p.ProcessId]}else{$privateWsAvailable=$false}}
        [pscustomobject]@{
            time=$now.ToString('o'); elapsed=[math]::Round(($now-$started).TotalSeconds,2); group=$label
            cpuPercent=[math]::Round($cpu,4); privateMiB=[math]::Round(($tree|Measure-Object PrivatePageCount -Sum).Sum/1MB,2)
            workingSetMiB=[math]::Round(($tree|Measure-Object WorkingSetSize -Sum).Sum/1MB,2)
            privateWorkingSetMiB=$(if($privateWsAvailable){[math]::Round($privateWs/1MB,2)});
            gpuPercent=$(if($gpu.Count){$gpu.Sum}); readKiBps=[math]::Round($read,2); writeKiBps=[math]::Round($write,2)
            processes=$tree.Count; threads=($tree|Measure-Object ThreadCount -Sum).Sum
            handles=($tree|Measure-Object HandleCount -Sum).Sum; pids=($tree.ProcessId -join ';')
        }
    }
}
Get-ProcessSnapshot | Out-Null
do {
    Start-Sleep -Seconds $Step
    Get-ProcessSnapshot | Export-Csv -LiteralPath $OutputFile -Append -NoTypeInformation -Encoding UTF8
} while(((Get-Date)-$started).TotalSeconds -lt $Seconds -and (Get-Process -Id $PrototypePid -ErrorAction SilentlyContinue))

