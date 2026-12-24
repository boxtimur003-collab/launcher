# Disposable QA route test. Do not execute until root explicitly reviews and activates dedicated workflow.
. "$PSScriptRoot/LocalNetworkState.ps1"
Assert-QALab
$dir=Join-Path ([System.IO.Path]::GetTempPath()) 'timor-sing-box-1.14.11-windows-x64-qa'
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
function Wait-QAMarker([string]$file,[string]$expected,[Diagnostics.Process]$watchdog,[Diagnostics.Process]$helper=$null){
    $deadline=[DateTime]::UtcNow.AddSeconds(8)
    while([DateTime]::UtcNow -lt $deadline){
        if($watchdog.HasExited -or ($null -ne $helper -and $helper.HasExited)){throw 'Watchdog/helper exited before arm'}
        if(Test-Path -LiteralPath $file){
            $item=Get-Item -LiteralPath $file -Force
            if(($item.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0 -or $item.Length -gt 1024){throw 'QA marker invalid'}
            if((Get-Content -LiteralPath $file -Raw) -cne $expected){throw 'QA marker identity mismatch'}
            return
        }
        Start-Sleep -Milliseconds 50
    }
    throw 'QA marker timeout'
}
function Assert-BoundSocket([Net.Sockets.Socket]$sock,[hashtable]$journal){
    # Winsock IP_UNICAST_IF=31: SET interface index in network byte order; GET returns host order.
    # This explicitly limits outbound traffic to the owned interface, never the default interface.
    $actual=[int]$sock.GetSocketOption([Net.Sockets.SocketOptionLevel]::IP,[Net.Sockets.SocketOptionName]31)
    $local=$sock.LocalEndPoint -as [Net.IPEndPoint]
    if($null -eq $local){throw 'QA socket not bound'}
    # Independently ask Windows for the best route constrained by this exact interface and source.
    # A default route or absence of the expected connected prefix is always a hard failure.
    $selected=@(Find-NetRoute -InterfaceIndex ([uint32]$journal.owner.index) -LocalIPAddress '198.18.0.1' -RemoteIPAddress '198.18.0.2' -ErrorAction Stop)
    $route=@($selected|Where-Object {$null -ne $_.PSObject.Properties['DestinationPrefix']})
    $address=@($selected|Where-Object {$null -ne $_.PSObject.Properties['IPAddress']})
    if($route.Count -ne 1 -or $address.Count -ne 1 -or $address[0].InterfaceIndex -ne $journal.owner.index){throw 'QA best-route proof unavailable'}
    $proof=@{interfaceIndex=$actual;source=$local.Address.ToString();destination='198.18.0.2';routeInterfaceIndex=[int]$route[0].InterfaceIndex;routePrefix=[string]$route[0].DestinationPrefix;routeNextHop=[string]$route[0].NextHop;selectedSource=[string]$address[0].IPAddress}
    [void](Invoke-QAPolicy @{op='bound';before=$journal.before;current=(Get-QASnapshot);owner=$journal.owner;proof=$proof})
}
function Send-Exact([Net.Sockets.Socket]$sock,[byte[]]$bytes){
    if($bytes.Length -gt 1024){throw 'QA payload too large'}
    $offset=0
    while($offset -lt $bytes.Length){
        $n=$sock.Send($bytes,$offset,$bytes.Length-$offset,[Net.Sockets.SocketFlags]::None)
        if($n -le 0){throw 'QA send failed'};$offset+=$n
    }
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
    $nonce=[Guid]::NewGuid().ToString('N')
    $launch=[Threading.EventWaitHandle]::new($false,[Threading.EventResetMode]::AutoReset,"Local\$name-$nonce-launch")
    $event=[Threading.EventWaitHandle]::new($false,[Threading.EventResetMode]::AutoReset,"Local\$name-$nonce-stop")
    $journal=@{version=2;runId=$env:GITHUB_RUN_ID;name=$name;nonce=$nonce;phase='prepared';before=$baseline;owner=$null;helper=$null;parent=@{pid=$PID;startTicks=$parent.StartTime.ToUniversalTime().Ticks}}
    $watchdog=$null;$helper=$null;$client=$null;$sock=$null
    try{
        Check-Config $config
        # A journal/watchdog precedes first TUN mutation. No automatic adapter/route changes here.
        Write-QAJournal $journal
        Remove-Item -LiteralPath (Join-Path $dir 'watchdog.result') -ErrorAction SilentlyContinue
        $watchdog=Start-Fixed (Join-Path $PSHOME 'pwsh.exe') @('-NoProfile','-NonInteractive','-File',(Join-Path $PSScriptRoot 'Watchdog.ps1'),'-Name',$name,'-Nonce',$nonce)
        $watchIdentity=@{pid=$watchdog.Id;startTicks=$watchdog.StartTime.ToUniversalTime().Ticks}
        Wait-QAMarker (Join-Path $dir "$name.$nonce.watchdog-ready") (Get-QAMarker $journal $watchIdentity 'READY') $watchdog
        # Helper is created stalled on the launch event; no core creation before exact journal and armed watchdog.
        $helper=Start-Fixed (Join-Path $dir 'TunQaJobSupervisor.exe') @($name,[string]$port,[string]$PID,[string]($parent.StartTime.ToUniversalTime().Ticks),$nonce,[string]$watchdog.Id,[string]($watchdog.StartTime.ToUniversalTime().Ticks))
        $journal.helper=@{pid=$helper.Id;startTicks=$helper.StartTime.ToUniversalTime().Ticks}
        $journal.phase='helper-recorded';Write-QAJournal $journal
        Wait-QAMarker (Join-Path $dir "$name.$nonce.watchdog-armed") (Get-QAMarker $journal $watchIdentity 'ARMED') $watchdog $helper
        if($watchdog.HasExited -or $helper.HasExited){throw 'QA watchdog/helper exited'}
        [void]$launch.Set()
        $deadline=[DateTime]::UtcNow.AddSeconds(3)
        $owner=$null
        while([DateTime]::UtcNow -lt $deadline -and -not $helper.HasExited -and -not $watchdog.HasExited){
            try{
                $owner=(Invoke-QAPolicy @{op='prove';before=$baseline;current=(Get-QASnapshot);name=$name}).owner
                break
            }catch{Start-Sleep -Milliseconds 100}
        }
        if($null -eq $owner){throw 'TUN ownership/readiness not proven within bound'}
        $journal.owner=$owner;$journal.phase='owned';Write-QAJournal $journal
        # Re-prove immediately before the single synthetic request. No system proxy, no DNS.
        [void](Invoke-QAPolicy @{op='prove';before=$baseline;current=(Get-QASnapshot);name=$name})
        # IPv4 TCP socket explicitly pinned to the owned interface and source address; no HTTP client, proxy, DNS, IPv6 or fallback.
        $sock=[Net.Sockets.Socket]::new([Net.Sockets.AddressFamily]::InterNetwork,[Net.Sockets.SocketType]::Stream,[Net.Sockets.ProtocolType]::Tcp)
        $sock.SendTimeout=1000;$sock.ReceiveTimeout=1000
        if($owner.index -le 0 -or $owner.index -gt 0xffffff){throw 'Invalid QA interface index'}
        $sock.SetSocketOption([Net.Sockets.SocketOptionLevel]::IP,[Net.Sockets.SocketOptionName]31,[Net.IPAddress]::HostToNetworkOrder([int]$owner.index))
        $sock.Bind([Net.IPEndPoint]::new([Net.IPAddress]::Parse('198.18.0.1'),0))
        Assert-BoundSocket $sock $journal
        if($watchdog.HasExited -or $helper.HasExited){throw 'QA helper/watchdog exited'}
        $listen=$target.AcceptTcpClientAsync()
        $connect=$sock.ConnectAsync([Net.IPEndPoint]::new([Net.IPAddress]::Parse('198.18.0.2'),$port))
        if(-not $connect.Wait(3000) -or -not $sock.Connected){throw 'Bound benchmark destination unavailable'}
        Assert-BoundSocket $sock $journal
        if($sock.RemoteEndPoint.Address.ToString() -cne '198.18.0.2' -or $sock.RemoteEndPoint.Port -ne $port -or $watchdog.HasExited -or $helper.HasExited){throw 'Unexpected QA connection'}
        Send-Exact $sock ([Text.Encoding]::ASCII.GetBytes("GET /qa HTTP/1.1`r`nHost: 198.18.0.2:$port`r`nConnection: close`r`n`r`n"))
        if(-not $listen.Wait(3000)){throw 'Mock target not reached'}
        $client=$listen.Result;$stream=$client.GetStream();$stream.ReadTimeout=1000;$stream.WriteTimeout=1000
        $buffer=New-Object byte[] 1024;$count=$stream.Read($buffer,0,$buffer.Length)
        if($count -lt 1 -or -not ([Text.Encoding]::ASCII.GetString($buffer,0,$count).StartsWith('GET /qa '))){throw 'Unexpected mock payload'}
        $marker='timor-tun-qa-'+[Guid]::NewGuid().ToString('N').Substring(0,8)
        $responseText="HTTP/1.1 200 OK`r`nContent-Length: $($marker.Length)`r`nConnection: close`r`n`r`n$marker"
        $respond=[Text.Encoding]::ASCII.GetBytes($responseText)
        $stream.Write($respond,0,$respond.Length);$client.Close();$client=$null
        $offset=0;$deadline=[DateTime]::UtcNow.AddSeconds(3)
        while([DateTime]::UtcNow -lt $deadline -and $offset -lt $respond.Length){
            $n=$sock.Receive($buffer,$offset,$respond.Length-$offset,[Net.Sockets.SocketFlags]::None)
            if($n -le 0){break};$offset+=$n
        }
        if($offset -ne $respond.Length -or [Text.Encoding]::ASCII.GetString($buffer,0,$offset) -cne $responseText){throw 'Synthetic response mismatch'}
        Assert-BoundSocket $sock $journal
        $sock.Dispose();$sock=$null
        if($crash){$helper.Kill()}else{[void]$event.Set()}
        if(-not $helper.WaitForExit(5000)){throw 'Helper exit unconfirmed'}
        if(-not $crash -and $helper.ExitCode -ne 0){throw 'Graceful CTRL_BREAK stop not confirmed'}
        $deadline=[DateTime]::UtcNow.AddSeconds(3)
        while((Get-Process -Name 'sing-box' -ErrorAction SilentlyContinue) -and [DateTime]::UtcNow -lt $deadline){Start-Sleep -Milliseconds 100}
        if(Get-Process -Name 'sing-box' -ErrorAction SilentlyContinue){throw 'Core exit unconfirmed'}
        Restore-QAOwned $journal
        $journal.phase='complete';Write-QAJournal $journal
        if(-not $watchdog.WaitForExit(3000) -or $watchdog.ExitCode -ne 0){throw 'Independent watchdog completion unconfirmed'}
        if((Get-Content -LiteralPath (Join-Path $dir 'watchdog.result') -Raw) -cne ('PASS|'+$journal.runId+'|'+$journal.nonce)){throw 'Watchdog did not confirm'}
        Write-Host $(if($crash){'PASS synthetic TUN payload, forced supervisor crash and exact rollback'}else{'PASS synthetic TUN payload, scoped graceful stop and exact rollback'})
    }finally{
        if($null -ne $client){$client.Close()}
        if($null -ne $sock){$sock.Dispose()}
        $target.Stop();$event.Dispose();$launch.Dispose()
        if($journal.phase -cne 'complete'){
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
