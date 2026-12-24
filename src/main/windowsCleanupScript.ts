/** Fixed Windows-only program. The main bundle supplies its build-time compiled
 * C# assembly and exact request over private stdin; never compile or load a file
 * from a runtime path, execute supplied code, or interpolate a request. */
export const WINDOWS_CLEANUP_SCRIPT = String.raw`$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)
$assemblyLine = [Console]::In.ReadLine()
$reqLine = [Console]::In.ReadLine()
if ($null -eq $assemblyLine -or $assemblyLine.Length -gt 87384 -or $null -eq $reqLine -or $reqLine.Length -gt 4000000 -or $null -ne [Console]::In.ReadLine()) { throw 'Invalid internal cleanup payload' }
$assemblyBytes = [Convert]::FromBase64String($assemblyLine)
if ($assemblyBytes.Length -lt 1024 -or $assemblyBytes.Length -gt 65536) { throw 'Invalid embedded cleanup assembly' }
$sha = [Security.Cryptography.SHA256]::Create()
try { $digest = ([BitConverter]::ToString($sha.ComputeHash($assemblyBytes))).Replace('-','').ToLowerInvariant() } finally { $sha.Dispose() }
if ($digest -cne '__TIMOR_EMBEDDED_CLEANUP_SHA256__') { throw 'Embedded cleanup assembly integrity mismatch' }
$assembly = [Reflection.Assembly]::Load($assemblyBytes)
$nativeType = $assembly.GetType('TimorOwnedUpdateFile', $true)
$inspect = $nativeType.GetMethod('Inspect',[Type[]]@([string]))
$remove = $nativeType.GetMethod('Remove',[Type[]]@([string],[string]))
if ($null -eq $inspect -or !$inspect.IsStatic -or $null -eq $remove -or !$remove.IsStatic) { throw 'Invalid native cleanup methods' }
$req = ConvertFrom-Json ([Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($reqLine)))
$out = @()
if ($req.op -ceq 'inspect' -and @($req.paths).Count -ge 1 -and @($req.paths).Count -le 20) {
  foreach ($p in @($req.paths)) {
    if ($p -isnot [string]) { throw 'Invalid cleanup path' }
    $out += ,($inspect.Invoke($null,[object[]]@([string]$p)))
  }
} elseif ($req.op -ceq 'remove' -and @($req.files).Count -ge 1 -and @($req.files).Count -le 20) {
  foreach ($p in @($req.files)) {
    if ($p.path -isnot [string] -or $p.fingerprint -isnot [string]) { throw 'Invalid cleanup identity' }
    $out += ,($remove.Invoke($null,[object[]]@([string]$p.path,[string]$p.fingerprint)))
  }
} else { throw 'Unsupported internal cleanup request' }
ConvertTo-Json -InputObject $out -Compress -Depth 4
`;
