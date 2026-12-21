param([Parameter(Mandatory=$true)][string]$OutputDirectory,
      [string]$TestExecutable=(Join-Path $PSScriptRoot 'build\file-shelf-test.exe'))
$ErrorActionPreference='Stop'
if(!(Test-Path -LiteralPath $TestExecutable -PathType Leaf)){throw 'Build the lab first.'}
New-Item -ItemType Directory -Force -Path $OutputDirectory|Out-Null
$run=Join-Path $OutputDirectory ('shell-drop-'+[Guid]::NewGuid().ToString('N'))
$sourceA=Join-Path $run 'source-a'
$sourceB=Join-Path $run 'source-b'
$destination=Join-Path $run 'destination'
New-Item -ItemType Directory -Path $sourceA,$sourceB,$destination -Force|Out-Null
$a=Join-Path $sourceA 'alpha.txt'
$b=Join-Path $sourceB 'beta-课程.txt'
Set-Content -LiteralPath $a -Value 'Aevora disposable test fixture A' -Encoding utf8
Set-Content -LiteralPath $b -Value 'Aevora disposable test fixture B' -Encoding utf8
$beforeA=(Get-FileHash -LiteralPath $a).Hash
$beforeB=(Get-FileHash -LiteralPath $b).Hash
$stdout=Join-Path $run 'stdout.log'
$stderr=Join-Path $run 'stderr.log'
$arguments=@('--shell-copy-test',('"' + $destination + '"'),('"' + $a + '"'),('"' + $b + '"'))
$test=Start-Process -FilePath $TestExecutable -ArgumentList $arguments -PassThru -WindowStyle Hidden -RedirectStandardOutput $stdout -RedirectStandardError $stderr
$completed=$test.WaitForExit(15000)
if(!$completed -and !$test.HasExited){$test.Kill();$test.WaitForExit()}
$copyA=Join-Path $destination 'alpha.txt'
$copyB=Join-Path $destination 'beta-课程.txt'
$originalsUnchanged=(Test-Path -LiteralPath $a) -and (Test-Path -LiteralPath $b) -and ((Get-FileHash $a).Hash -eq $beforeA) -and ((Get-FileHash $b).Hash -eq $beforeB)
[pscustomobject]@{
    completedWithin15s=$completed
    exitCode=if($completed){$test.ExitCode}else{-1}
    originalFilesUnchanged=$originalsUnchanged
    copiedA=(Test-Path $copyA) -and ((Get-FileHash $copyA).Hash -eq $beforeA)
    copiedB=(Test-Path $copyB) -and ((Get-FileHash $copyB).Hash -eq $beforeB)
    log=[string](Get-Content -LiteralPath $stdout -Raw)
    output=$run
} | ConvertTo-Json | Tee-Object -FilePath (Join-Path $run 'result.json')
