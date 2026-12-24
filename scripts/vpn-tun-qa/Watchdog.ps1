# Independent bounded watchdog started and proven ready before any TUN mutation.
param([Parameter(Mandatory=$true)][string]$Name,[Parameter(Mandatory=$true)][string]$Nonce)
. "$PSScriptRoot/LocalNetworkState.ps1"
Assert-QALab
$dir=Join-Path ([System.IO.Path]::GetTempPath()) 'timor-sing-box-1.14.11-windows-x64-qa'
$file=Join-Path $dir 'tun-journal.json'
$result=Join-Path $dir 'watchdog.result'
$me=Get-Process -Id $PID
$watchdog=@{pid=$PID;startTicks=$me.StartTime.ToUniversalTime().Ticks}
$hasArmed=$false;$recordedHelper=$null;$baseline=$null;$recordedParent=$null
function Assert-QAFrozenJournal([hashtable]$j){
    Assert-QAJournal $j $Name $Nonce
    if($null -eq $baseline -or $null -eq $recordedParent -or $j.parent.pid -ne $recordedParent.pid -or $j.parent.startTicks -ne $recordedParent.startTicks){throw 'Frozen parent/baseline absent or identity changed'}
    [void](Invoke-QAPolicy @{op='rollback';before=$baseline;current=$j.before})
    if($hasArmed -and ($null -eq $j.helper -or $j.helper.pid -ne $recordedHelper.pid -or $j.helper.startTicks -ne $recordedHelper.startTicks)){throw 'Helper identity changed'}
}
try{
    $j=Get-Content -LiteralPath $file -Raw|ConvertFrom-Json -AsHashtable
    Assert-QAJournal $j $Name $Nonce
    if($j.phase -cne 'prepared' -or $null -ne $j.helper -or -not (Test-QAProcess $j.parent 'pwsh')){throw 'Invalid pre-launch journal'}
    # Independently re-read full baseline before reporting ready.
    $baseline=Get-QASnapshot;[void](Invoke-QAPolicy @{op='rollback';before=$baseline;current=$j.before})
    $recordedParent=@{pid=$j.parent.pid;startTicks=$j.parent.startTicks}
    $ready=Join-Path $dir "$Name.$Nonce.watchdog-ready"
    $armed=Join-Path $dir "$Name.$Nonce.watchdog-armed"
    Write-QAMarker $ready (Get-QAMarker $j $watchdog 'READY')
    $deadline=[DateTime]::UtcNow.AddSeconds(35)
    while([DateTime]::UtcNow -lt $deadline){
        $j=Get-Content -LiteralPath $file -Raw|ConvertFrom-Json -AsHashtable
        Assert-QAFrozenJournal $j
        if(-not (Test-QAProcess $j.parent 'pwsh')){break}
        if($j.phase -ceq 'helper-recorded' -and -not $hasArmed){
            if(-not (Test-QAProcess $j.helper 'TunQaJobSupervisor')){throw 'Helper identity not journaled/live'}
            # The helper is deliberately stalled on launch gate; baseline must still be unchanged.
            [void](Invoke-QAPolicy @{op='rollback';before=$baseline;current=(Get-QASnapshot)})
            $recordedHelper=@{pid=$j.helper.pid;startTicks=$j.helper.startTicks}
            Write-QAMarker $armed (Get-QAMarker $j $watchdog 'ARMED')
            $hasArmed=$true
        }
        if($j.phase -ceq 'complete'){
            # Parent's phase is a request to verify, never a successful result by itself.
            if(-not $hasArmed -or $null -eq $j.owner -or (Test-QAProcess $j.helper 'TunQaJobSupervisor') -or (Get-Process -Name 'sing-box','TunQaJobSupervisor' -ErrorAction SilentlyContinue)){throw 'Completion without owned process exit'}
            [void](Invoke-QAPolicy @{op='rollback';before=$baseline;current=(Get-QASnapshot)})
            Write-QAMarker $result ('PASS|'+$j.runId+'|'+$j.nonce)
            exit 0
        }
        Start-Sleep -Milliseconds 100
    }
    $j=Get-Content -LiteralPath $file -Raw|ConvertFrom-Json -AsHashtable
    Assert-QAFrozenJournal $j
    $j.before=$baseline
    Stop-OwnedHelper $j
    Start-Sleep -Milliseconds 1000
    Restore-QAOwned $j
    Write-QAMarker $result ('RECOVERED|'+$j.runId+'|'+$j.nonce)
    exit 2
}catch{
    # No successful marker after any abnormal condition, including a failed independent baseline check.
    try{
        $j=Get-Content -LiteralPath $file -Raw|ConvertFrom-Json -AsHashtable
        Assert-QAFrozenJournal $j
        $j.before=$baseline
        Stop-OwnedHelper $j
        Start-Sleep -Milliseconds 1000
        Restore-QAOwned $j
    }catch{}
    Write-QAMarker $result ('BLOCKED|'+$env:GITHUB_RUN_ID+'|'+$Nonce)
    exit 3
}
