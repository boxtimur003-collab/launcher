# Source-only disposable TUN QA helpers. Never dot-source from launcher or user's machine.
Set-StrictMode -Version Latest
$ErrorActionPreference='Stop'
function Assert-QALab {
    if($env:GITHUB_ACTIONS -cne 'true' -or $env:RUNNER_ENVIRONMENT -cne 'github-hosted' -or $env:GITHUB_REF -cne 'refs/heads/qa/vpn-tun-proof-dec24' -or $env:TIMOR_TUN_QA_ACTIVATE -cne 'owner-reviewed-disposable-only' -or $env:GITHUB_RUN_ID -notmatch '^[1-9][0-9]{0,20}$'){throw 'Not authorized GitHub-hosted disposable QA'}
    if(-not $IsWindows -or $env:RUNNER_OS -cne 'Windows' -or $env:RUNNER_ARCH -cne 'X64' -or [System.Runtime.InteropServices.RuntimeInformation]::OSArchitecture -ne 'X64'){throw 'Windows x64 disposable runner required'}
    $dir=Join-Path ([System.IO.Path]::GetTempPath()) 'timor-sing-box-1.14.11-windows-x64-qa'
    $marker=Join-Path $dir '.timor-qa-owner'
    foreach($p in @($dir,$marker)){
        $item=Get-Item -LiteralPath $p -Force -ErrorAction Stop
        if(($item.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0){throw 'QA marker path is redirected'}
    }
    if((Get-Content -LiteralPath $marker -Raw) -cne $env:GITHUB_RUN_ID){throw 'QA run ID marker mismatch'}
    if(-not ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)){throw 'QA administrative token unavailable'}
}
function Digest([string]$text){
    $sha=[Security.Cryptography.SHA256]::Create()
    try{return [Convert]::ToHexString($sha.ComputeHash([Text.Encoding]::UTF8.GetBytes($text))).ToLowerInvariant()}finally{$sha.Dispose()}
}
function Get-QASnapshot {
     # Snapshot includes selected HKCU proxy fields and WinHTTP report, not every possible application proxy setting.
    # Raw network snapshot retained only in disposable runner journal/memory; never output as logs.
    $adapters=@(Get-NetAdapter -IncludeHidden -ErrorAction Stop | ForEach-Object { [ordered]@{index=[int]$_.ifIndex;guid=[string]$_.InterfaceGuid;name=[string]$_.Name} })
    $addresses=@();$routes=@()
    foreach($store in @('ActiveStore','PersistentStore')){
        $addresses+=@(Get-NetIPAddress -PolicyStore $store -ErrorAction Stop | ForEach-Object { [ordered]@{index=[int]$_.InterfaceIndex;family=[string]$_.AddressFamily;address=[string]$_.IPAddress;prefixLength=[int]$_.PrefixLength;store=$store} })
        $routes+=@(Get-NetRoute -PolicyStore $store -ErrorAction Stop | ForEach-Object { [ordered]@{index=[int]$_.InterfaceIndex;family=[string]$_.AddressFamily;prefix=[string]$_.DestinationPrefix;nextHop=[string]$_.NextHop;metric=[int]$_.RouteMetric;store=$store} })
    }
    $dns=@(Get-DnsClientServerAddress -ErrorAction Stop | ForEach-Object { [ordered]@{index=[int]$_.InterfaceIndex;family=[string]$_.AddressFamily;servers=@($_.ServerAddresses)} })
    $proxy=Get-ItemProperty 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Internet Settings' -ErrorAction Stop | Select-Object ProxyEnable,ProxyServer,AutoConfigURL
    $winHttp=(& netsh.exe winhttp show proxy|Out-String);if($LASTEXITCODE -ne 0){throw 'WinHTTP read failed'}
    return [ordered]@{adapters=$adapters;addresses=$addresses;routes=$routes;dns=$dns;proxyDigest=(Digest ($proxy|ConvertTo-Json -Compress));winHttpDigest=(Digest $winHttp)}
}
function Invoke-QAPolicy([hashtable]$request){
    $dir=Join-Path ([System.IO.Path]::GetTempPath()) 'timor-sing-box-1.14.11-windows-x64-qa'
    $json=$request|ConvertTo-Json -Depth 12 -Compress
    # Fixed local policy bundle, no shell commands/path received from IPC or external process.
    $answer=$json | & node (Join-Path $dir 'tun-policy.cjs') 2>$null
    if($LASTEXITCODE -ne 0){throw 'TUN QA policy rejected'}
    return ($answer|ConvertFrom-Json -AsHashtable)
}
function Write-QAJournal([hashtable]$journal){
    $dir=Join-Path ([System.IO.Path]::GetTempPath()) 'timor-sing-box-1.14.11-windows-x64-qa'
    $file=Join-Path $dir 'tun-journal.json';$tmp=Join-Path $dir 'tun-journal.tmp'
    [IO.File]::WriteAllText($tmp,($journal|ConvertTo-Json -Depth 12 -Compress))
    [IO.File]::Move($tmp,$file,$true)
}
function Stop-OwnedHelper([hashtable]$journal){
    if($null -eq $journal.helper){return}
    $p=Get-Process -Id ([int]$journal.helper.pid) -ErrorAction SilentlyContinue
    if($null -ne $p){
        if($p.StartTime.ToUniversalTime().Ticks -ne [long]$journal.helper.startTicks -or $p.ProcessName -ne 'TunQaJobSupervisor'){throw 'Helper identity changed'}
        if(-not $p.HasExited){$p.Kill();if(-not $p.WaitForExit(3000)){throw 'Helper exit unconfirmed'}}
    }
}
function Restore-QAOwned([hashtable]$journal){
    Assert-QALab
    $current=Get-QASnapshot
    try{[void](Invoke-QAPolicy @{op='rollback';before=$journal.before;current=$current});return}catch{}
    if($null -eq $journal.owner){throw 'No proven QA ownership; discard runner'}
    $owner=$journal.owner
    if($owner.name -notmatch '^TimorVpnQa-[a-f0-9]{8}$' -or $owner.createdAddress -ne '198.18.0.1'){throw 'Unexpected ownership'}
    $answer=Invoke-QAPolicy @{op='cleanup';before=$journal.before;current=$current;owner=$owner}
    $plan=$answer.plan
    # Revalidate identity and all route/adapter state before each narrowly targeted active-store removal.
    foreach($r in @($plan.route)){
        $fresh=Invoke-QAPolicy @{op='cleanup';before=$journal.before;current=(Get-QASnapshot);owner=$owner}
        if(@($fresh.plan.route|Where-Object { $_.prefix -eq $r.prefix -and $_.index -eq $r.index -and $_.metric -eq $r.metric -and $_.nextHop -eq $r.nextHop }).Count -ne 1){throw 'Route ownership changed'}
        if($r.index -ne $owner.index -or $r.family -ne 'IPv4' -or $r.store -ne 'ActiveStore' -or $r.nextHop -ne '0.0.0.0' -or $r.prefix -notin @('198.18.0.0/30','198.18.0.1/32','198.18.0.3/32')){throw 'Unexpected route'}
        $match=@(Get-NetRoute -PolicyStore ActiveStore -InterfaceIndex ([int]$r.index) -DestinationPrefix $r.prefix -ErrorAction Stop | Where-Object { $_.NextHop -eq $r.nextHop -and $_.RouteMetric -eq $r.metric })
        if($match.Count -ne 1){throw 'Exact QA route missing or ambiguous'}
        $match[0]|Remove-NetRoute -Confirm:$false -ErrorAction Stop|Out-Null
    }
    foreach($a in @($plan.address)){
        $fresh=Invoke-QAPolicy @{op='cleanup';before=$journal.before;current=(Get-QASnapshot);owner=$owner}
        if(@($fresh.plan.address|Where-Object { $_.address -eq $a.address -and $_.index -eq $a.index -and $_.prefixLength -eq $a.prefixLength }).Count -ne 1){throw 'Address ownership changed'}
        if($a.index -ne $owner.index -or $a.family -ne 'IPv4' -or $a.store -ne 'ActiveStore' -or $a.address -ne '198.18.0.1' -or $a.prefixLength -ne 30){throw 'Unexpected address'}
        $match=@(Get-NetIPAddress -PolicyStore ActiveStore -InterfaceIndex ([int]$a.index) -IPAddress '198.18.0.1' -ErrorAction Stop | Where-Object PrefixLength -eq 30)
        if($match.Count -ne 1){throw 'Exact QA address missing or ambiguous'}
        $match[0]|Remove-NetIPAddress -Confirm:$false -ErrorAction Stop|Out-Null
    }
    # Never remove drivers/adapters, DNS, IPv6, default or persistent records. If adapter is not auto-removed, fail.
    [void](Invoke-QAPolicy @{op='rollback';before=$journal.before;current=(Get-QASnapshot)})
}

function Assert-QAJournal([hashtable]$j,[string]$name,[string]$nonce){
    if($j.version -ne 2 -or $j.runId -cne $env:GITHUB_RUN_ID -or $j.name -cne $name -or $j.nonce -cne $nonce -or $name -cnotmatch '^TimorVpnQa-[a-f0-9]{8}$' -or $nonce -cnotmatch '^[a-f0-9]{32}$'){throw 'QA journal identity mismatch'}
    if($j.parent.pid -le 0 -or $j.parent.startTicks -le 0 -or $j.phase -notin @('prepared','helper-recorded','owned','complete')){throw 'QA journal phase mismatch'}
}
function Test-QAProcess([hashtable]$identity,[string]$expectedName){
    if($null -eq $identity -or $identity.pid -le 0 -or $identity.startTicks -le 0){return $false}
    $p=Get-Process -Id ([int]$identity.pid) -ErrorAction SilentlyContinue
    return ($null -ne $p -and -not $p.HasExited -and $p.StartTime.ToUniversalTime().Ticks -eq [long]$identity.startTicks -and $p.ProcessName -ceq $expectedName)
}
function Get-QAMarker([hashtable]$j,[hashtable]$watchdog,[string]$kind){
    if($kind -notin @('READY','ARMED')){throw 'Bad QA marker kind'}
    $s="$kind|$($j.runId)|$($j.nonce)|$($j.name)|$($j.parent.pid)|$($j.parent.startTicks)|$($watchdog.pid)|$($watchdog.startTicks)"
    if($kind -ceq 'ARMED'){
        if($null -eq $j.helper){throw 'No helper journal'}
        $s+="|$($j.helper.pid)|$($j.helper.startTicks)"
    }
    return $s
}
function Write-QAMarker([string]$file,[string]$value){
    $tmp=$file+'.tmp';[IO.File]::WriteAllText($tmp,$value);[IO.File]::Move($tmp,$file,$true)
}
