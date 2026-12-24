# Disposable QA route test. Do not execute until root explicitly reviews and activates dedicated workflow.
. "$PSScriptRoot/LocalNetworkState.ps1"
Assert-QALab
$dir=Join-Path ([System.IO.Path]::GetTempPath()) 'timor-sing-box-1.14.11-windows-x64-qa'
if(-not (Test-Path -LiteralPath (Join-Path $dir '.timor-qa-owner'))){throw 'Isolated directory marker missing'}
if(Get-Process -Name 'sing-box','TunQaJobSupervisor' -ErrorAction SilentlyContinue){throw 'Existing core or supervisor; abort'}
function Start-Fixed([string]$file,[string[]]$arguments){
    $info=[Diagnostics.ProcessStartInfo]::new()
    $info.FileName=$file;$info.UseShellExecute=$false;$info.CreateNoWindow=$true;$info.WorkingDirectory=$dir
    foreach($arg in $arguments){$info.ArgumentList.Add($arg)}
    return [Diagnostics.Process]::Start($info)
}
function Check-Config([string]$config){
    $info=[Diagnostics.ProcessStartInfo]::new()
    $info.FileName=Join-Path $dir 'sing-box.exe';$info.UseShellExecute=$false;$info.CreateNoWindow=$true;$info.WorkingDirectory=$dir
    $info.ArgumentList.Add('check');$info.ArgumentList.Add('-c');$info.ArgumentList.Add('stdin')
    $info.RedirectStandardInput=$true;$info.RedirectStandardOutput=$true;$info.RedirectStandardError=$true
    $info.Environment.Clear();$info.Environment['SystemRoot']=$env:SystemRoot;$info.Environment['WINDIR']=$env:SystemRoot;$info.Environment['PATH']="$dir;$env:SystemRoot/System32";$info.Environment['TEMP']=$dir;$info.Environment['TMP']=$dir
    $p=[Diagnostics.Process]::Start($info)
    try{
        $stdout=$p.StandardOutput.ReadToEndAsync();$stderr=$p.StandardError.ReadToEndAsync()
        $p.StandardInput.Write($config);$p.StandardInput.Close()
        if(-not $p.WaitForExit(3000)){$p.Kill();$p.WaitForExit(1000)|Out-Null;throw 'Check timeout'}
        if($p.ExitCode -ne 0){throw 'Pinned core TUN schema check failed'}
        # Do not log stdout/stderr/config, only fixed status.
        $stdout.Wait(500)|Out-Null;$stderr.Wait(500)|Out-Null
    }finally{if(-not $p.HasExited){$p.Kill()};$p.Dispose()}
}
function Test-LocalTun([bool]$crash){
    $name='TimorVpnQa-'+[Guid]::NewGuid().ToString('N').Substring(0,8)
    $parent=Get-Process -Id $PID
    $baseline=Get-QASnapshot
    [void](Invoke-QAPolicy @{op='preflight';before=$baseline;name=$name})
    $target=[Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback,0)
    $target.Start()
    $port=([Net.IPEndPoint]$target.LocalEndpoint).Port
    $config=(Invoke-QAPolicy @{op='config';name=$name;port=$port}).config
    $event=[Threading.EventWaitHandle]::new($false,[Threading.EventResetMode]::AutoReset,"Local\$name-stop")
    $journal=@{before=$baseline;owner=$null;helper=$null;complete=$false;parent=@{pid=$PID;startTicks=$parent.StartTime.ToUniversalTime().Ticks}}
    $watchdog=$null;$helper=$null;$client=$null;$http=$null
    try{
        Check-Config $config
        # A journal/watchdog precedes first TUN mutation. No automatic adapter/route changes here.
        Write-QAJournal $journal
        Remove-Item -LiteralPath (Join-Path $dir 'watchdog.result') -ErrorAction SilentlyContinue
        $watchdog=Start-Fixed (Join-Path $PSHOME 'pwsh.exe') @('-NoProfile','-NonInteractive','-File',(Join-Path $PSScriptRoot 'Watchdog.ps1'))
        if($watchdog.HasExited){throw 'Independent watchdog did not start'}
        $helper=Start-Fixed (Join-Path $dir 'TunQaJobSupervisor.exe') @($name,[string]$port,[string]$PID,[string]($parent.StartTime.ToUniversalTime().Ticks))
        $journal.helper=@{pid=$helper.Id;startTicks=$helper.StartTime.ToUniversalTime().Ticks};Write-QAJournal $journal
        $deadline=[DateTime]::UtcNow.AddSeconds(3)
        $owner=$null
        while([DateTime]::UtcNow -lt $deadline -and -not $helper.HasExited){
            try{
                $owner=(Invoke-QAPolicy @{op='prove';before=$baseline;current=(Get-QASnapshot);name=$name}).owner
                break
            }catch{Start-Sleep -Milliseconds 100}
        }
        if($null -eq $owner){throw 'TUN ownership/readiness not proven within bound'}
        $journal.owner=$owner;Write-QAJournal $journal
        # Re-prove immediately before the single synthetic request. No system proxy, no DNS.
        [void](Invoke-QAPolicy @{op='prove';before=$baseline;current=(Get-QASnapshot);name=$name})
        $handler=[Net.Http.HttpClientHandler]::new();$handler.UseProxy=$false;$handler.AllowAutoRedirect=$false
        $http=[Net.Http.HttpClient]::new($handler);$http.Timeout=[TimeSpan]::FromSeconds(3)
        $listen=$target.AcceptTcpClientAsync()
        $pending=$http.GetStringAsync("http://198.18.0.2:$port/qa")
        if(-not $listen.Wait(3000)){throw 'Mock target not reached'}
        $client=$listen.Result;$stream=$client.GetStream();$stream.ReadTimeout=1000;$stream.WriteTimeout=1000
        $buffer=New-Object byte[] 1024;$count=$stream.Read($buffer,0,$buffer.Length)
        if($count -lt 1 -or -not ([Text.Encoding]::ASCII.GetString($buffer,0,$count).StartsWith('GET /qa '))){throw 'Unexpected mock payload'}
        $marker='timor-tun-qa-'+[Guid]::NewGuid().ToString('N').Substring(0,8)
        $respond=[Text.Encoding]::ASCII.GetBytes("HTTP/1.1 200 OK`r`nContent-Length: $($marker.Length)`r`nConnection: close`r`n`r`n$marker")
        $stream.Write($respond,0,$respond.Length);$client.Close();$client=$null
        if(-not $pending.Wait(3000) -or $pending.Result -ne $marker){throw 'Synthetic response mismatch'}
        if($crash){$helper.Kill()}else{[void]$event.Set()}
        if(-not $helper.WaitForExit(5000)){throw 'Helper exit unconfirmed'}
        if(-not $crash -and $helper.ExitCode -ne 0){throw 'Graceful CTRL_BREAK stop not confirmed'}
        $deadline=[DateTime]::UtcNow.AddSeconds(3)
        while((Get-Process -Name 'sing-box' -ErrorAction SilentlyContinue) -and [DateTime]::UtcNow -lt $deadline){Start-Sleep -Milliseconds 100}
        if(Get-Process -Name 'sing-box' -ErrorAction SilentlyContinue){throw 'Core exit unconfirmed'}
        Restore-QAOwned $journal
        $journal.complete=$true;Write-QAJournal $journal
        if(-not $watchdog.WaitForExit(3000) -or $watchdog.ExitCode -ne 0){throw 'Independent watchdog completion unconfirmed'}
        if((Get-Content -LiteralPath (Join-Path $dir 'watchdog.result') -Raw) -ne 'PASS'){throw 'Watchdog did not confirm'}
        Write-Host $(if($crash){'PASS synthetic TUN payload, forced supervisor crash and exact rollback'}else{'PASS synthetic TUN payload, scoped graceful stop and exact rollback'})
    }finally{
        if($null -ne $client){$client.Close()}
        if($null -ne $http){$http.Dispose()}
        $target.Stop();$event.Dispose()
        if(-not $journal.complete){
            # On abnormal exit independent watchdog owns a second bounded attempt. Never claim success.
            try{Stop-OwnedHelper $journal;Restore-QAOwned $journal}catch{Write-Host 'BLOCKED cleanup; discard QA runner'}
        }
        if($null -ne $helper){$helper.Dispose()}
        if($null -ne $watchdog){$watchdog.Dispose()}
    }
}
try{
    Test-LocalTun $false
    Test-LocalTun $true
    Write-Host 'PASS only benchmark prefix and loopback synthetic payload, full baseline restored'
}catch{
    Write-Host 'TUN QA FAILED/CLOSED; discard runner. No raw network state logged.'
    exit 1
}
