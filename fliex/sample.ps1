param($label,[int]$seconds=20,[int]$step=5)
function Sample {
 $all=Get-CimInstance Win32_Process -Property Name,ProcessId,ParentProcessId,KernelModeTime,UserModeTime,PrivatePageCount,ReadTransferCount,WriteTransferCount,ThreadCount
 $tree=@($all|Where-Object Name -in 'seelen-ui.exe','slu-service.exe')
 do{$n=$tree.Count;$tree+=@($all|Where-Object {$_.ParentProcessId -in $tree.ProcessId -and $_.ProcessId -notin $tree.ProcessId})}while($tree.Count -gt $n)
 $tree
}
$t=Get-Date;$last=Sample;$begin=Get-Date
do{
 Start-Sleep $step
 $cur=Sample;$end=Get-Date;$dt=($end-$begin).TotalSeconds
 $cpu=$r=$wr=0
 foreach($x in $cur){$y=$last|Where-Object ProcessId -eq $x.ProcessId;if($y){$cpu+=($x.KernelModeTime-$y.KernelModeTime)+($x.UserModeTime-$y.UserModeTime);$r+=$x.ReadTransferCount-$y.ReadTransferCount;$wr+=$x.WriteTransferCount-$y.WriteTransferCount}}
 $gpu=(Get-CimInstance Win32_PerfFormattedData_GPUPerformanceCounters_GPUEngine|Where-Object {$_.Name -match '^pid_(\d+)_' -and [int]$Matches[1] -in $cur.ProcessId}|Measure-Object UtilizationPercentage -Sum)
 [pscustomobject]@{time=$end.ToString("s");elapsed=[math]::Round(($end-$t).TotalSeconds,2);cpu=[math]::Round($cpu/1e5/$dt/[Environment]::ProcessorCount,3);privateMB=[math]::Round(($cur|Measure-Object PrivatePageCount -Sum).Sum/1MB,1);gpu=if($gpu.Count){$gpu.Sum};readKB=[int]($r/1024/$dt);writeKB=[int]($wr/1024/$dt);processes=$cur.Count;threads=($cur|Measure-Object ThreadCount -Sum).Sum;root=($cur|Where-Object Name -eq seelen-ui.exe).ProcessId} |Export-Csv "$PSScriptRoot\$label.csv" -Append -NoTypeInformation
 $last=$cur;$begin=$end
}while(($end-$t).TotalSeconds -lt $seconds)
