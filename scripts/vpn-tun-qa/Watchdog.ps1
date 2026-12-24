# Independent bounded watchdog started before any TUN mutation. No production service/installation.
. "$PSScriptRoot/LocalNetworkState.ps1"
Assert-QALab
$dir=Join-Path ([System.IO.Path]::GetTempPath()) 'timor-sing-box-1.14.11-windows-x64-qa'
$file=Join-Path $dir 'tun-journal.json'
$result=Join-Path $dir 'watchdog.result'
try{
    $deadline=[DateTime]::UtcNow.AddSeconds(35)
    while([DateTime]::UtcNow -lt $deadline){
        $j=Get-Content -LiteralPath $file -Raw|ConvertFrom-Json -AsHashtable
        if($j.complete){[IO.File]::WriteAllText($result,'PASS');exit 0}
        $parent=Get-Process -Id ([int]$j.parent.pid) -ErrorAction SilentlyContinue
        if($null -eq $parent -or $parent.StartTime.ToUniversalTime().Ticks -ne [long]$j.parent.startTicks){break}
        Start-Sleep -Milliseconds 100
    }
    $j=Get-Content -LiteralPath $file -Raw|ConvertFrom-Json -AsHashtable
    Stop-OwnedHelper $j
    # Job close kills core; wait bounded for owned adapter/route auto-cleanup.
    Start-Sleep -Milliseconds 1000
    Restore-QAOwned $j
    [IO.File]::WriteAllText($result,'RECOVERED');exit 2 # abnormal parent condition is never a successful QA
}catch{
    [IO.File]::WriteAllText($result,'BLOCKED');exit 3
}
