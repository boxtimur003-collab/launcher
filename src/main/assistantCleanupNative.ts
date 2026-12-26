/** AI-only, build-pinned native disposal. No updater calls, generic path deletion,
 * runtime compiler, shell interpolation or filesystem fallback. */
import {execFile} from 'node:child_process';
import fs from 'node:fs/promises';
import type {BigIntStats} from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {MODEL_CAP} from '../shared/assistantModelCatalog';
declare const __TIMOR_ASSISTANT_CLEANUP_ASSEMBLY__:string;
declare const __TIMOR_ASSISTANT_CLEANUP_ASSEMBLY_SHA256__:string;
const script=String.raw`$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)
$assemblyLine = [Console]::In.ReadLine()
$requestLine = [Console]::In.ReadLine()
if ($null -eq $assemblyLine -or $assemblyLine.Length -gt 87384 -or $null -eq $requestLine -or $requestLine.Length -gt 32768 -or $null -ne [Console]::In.ReadLine()) { throw 'Invalid assistant cleanup payload' }
$assemblyBytes = [Convert]::FromBase64String($assemblyLine)
if ($assemblyBytes.Length -lt 1024 -or $assemblyBytes.Length -gt 65536) { throw 'Invalid embedded assistant assembly' }
$sha = [Security.Cryptography.SHA256]::Create()
try { $digest = ([BitConverter]::ToString($sha.ComputeHash($assemblyBytes))).Replace('-','').ToLowerInvariant() } finally { $sha.Dispose() }
if ($digest -cne '__TIMOR_ASSISTANT_ASSEMBLY_SHA256__') { throw 'Assistant cleanup assembly integrity mismatch' }
$assembly = [Reflection.Assembly]::Load($assemblyBytes)
$nativeType = $assembly.GetType('TimorOwnedAssistantFile',$true)
$method = $nativeType.GetMethod('RemoveCaptured',[Type[]]@([string],[string],[string],[string],[string],[string],[string],[string],[string],[string]))
if ($null -eq $method -or !$method.IsStatic -or $method.ReturnType -ne [bool]) { throw 'Invalid assistant cleanup method' }
$req = ConvertFrom-Json ([Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($requestLine)))
if (@($req).Count -ne 1 -or $req.root -isnot [string] -or $req.file -isnot [string] -or $req.rootDev -isnot [string] -or $req.rootIno -isnot [string] -or $req.fileDev -isnot [string] -or $req.fileIno -isnot [string] -or $req.size -isnot [string] -or $req.birth -isnot [string] -or $req.mtime -isnot [string] -or $req.ctime -isnot [string]) { throw 'Invalid assistant cleanup identity' }
$result = $method.Invoke($null,[object[]]@($req.root,$req.file,$req.rootDev,$req.rootIno,$req.fileDev,$req.fileIno,$req.size,$req.birth,$req.mtime,$req.ctime))
if ($result -isnot [bool]) { throw 'Invalid assistant cleanup result' }
if ($result) { [Console]::WriteLine('true') } else { [Console]::WriteLine('false') }
`;
interface Request {root:string;file:string;rootDev:string;rootIno:string;fileDev:string;fileIno:string;size:string;birth:string;mtime:string;ctime:string}
const same=(a:string,b:string)=>a.toLowerCase()===b.toLowerCase();
const validPath=(p:string)=>/^[a-zA-Z]:\\/.test(p)&&p.length<=4096&&!/[<>":/|?*\x00-\x1f]/.test(p.slice(2))&&same(path.win32.resolve(p),p)&&p.slice(3).split('\\').length<=32&&p.slice(3).split('\\').every(x=>x.length>0&&!x.endsWith('.')&&!x.endsWith(' ')); // eslint-disable-line no-control-regex
const u64=(n:bigint)=>n>=0n&&n<=0xffffffffffffffffn;
/** Exact direct children only, and the actual captured Node file/root stamp is
 * carried to native code. No second path-only inspection or fresh identity. */
export function capturedAssistantRequest(root:string,rootId:BigIntStats,file:string,stamp:BigIntStats):Request|null{
 if(!validPath(root)||!validPath(file)||!same(path.win32.dirname(file),root)||!rootId.isDirectory()||rootId.isSymbolicLink()||!stamp.isFile()||stamp.isSymbolicLink()||stamp.nlink!==1n)return null;
 const dir=path.win32.basename(root),name=path.win32.basename(file);
 if(dir!=='assistant-temp'||!/^inference-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.gguf$/.test(name))return null;
 if(rootId.dev===0n||rootId.dev!==stamp.dev||rootId.dev>0xffffffffn||rootId.ino===0n||stamp.ino===0n||stamp.size>BigInt(MODEL_CAP)||[rootId.dev,rootId.ino,stamp.dev,stamp.ino,stamp.size,stamp.birthtimeNs,stamp.mtimeNs,stamp.ctimeNs].some(x=>!u64(x)))return null;
 return {root,file,rootDev:String(rootId.dev),rootIno:String(rootId.ino),fileDev:String(stamp.dev),fileIno:String(stamp.ino),size:String(stamp.size),birth:String(stamp.birthtimeNs),mtime:String(stamp.mtimeNs),ctime:String(stamp.ctimeNs)};
}
function embedded():{base64:string;sha:string}|null{
 const base64=typeof __TIMOR_ASSISTANT_CLEANUP_ASSEMBLY__==='string'?__TIMOR_ASSISTANT_CLEANUP_ASSEMBLY__:'',sha=typeof __TIMOR_ASSISTANT_CLEANUP_ASSEMBLY_SHA256__==='string'?__TIMOR_ASSISTANT_CLEANUP_ASSEMBLY_SHA256__:'';
 if(!base64||base64.length>87384||!/^[a-f0-9]{64}$/.test(sha))return null;
 const data=Buffer.from(base64,'base64');if(data.length<1024||data.length>65536||data.toString('base64')!==base64||createHash('sha256').update(data).digest('hex')!==sha)return null;
 return {base64,sha};
}
export async function nativeRemoveCapturedAssistant(root:string,rootId:BigIntStats,file:string,stamp:BigIntStats,signal?:AbortSignal):Promise<boolean>{
 if(process.platform!=='win32'||process.arch!=='x64'||signal?.aborted)return false;
 try{
  const request=capturedAssistantRequest(root,rootId,file,stamp),assembly=embedded();if(!request||!assembly)return false;
  const system=process.env.SystemRoot;if(!system||!/^[a-zA-Z]:\\/.test(system)||!same(path.resolve(system),system))return false;
  const rootSt=await fs.lstat(system);if(!rootSt.isDirectory()||rootSt.isSymbolicLink()||!same(await fs.realpath(system),system))return false;
  const exe=path.join(system,'System32','WindowsPowerShell','v1.0','powershell.exe'),st=await fs.lstat(exe);if(!st.isFile()||st.isSymbolicLink()||!same(await fs.realpath(exe),exe)||signal?.aborted)return false;
  const marker='__TIMOR_ASSISTANT_ASSEMBLY_SHA256__';if(script.split(marker).length!==2)return false;
  const encoded=Buffer.from(script.replace(marker,assembly.sha),'utf16le').toString('base64'),payload=Buffer.from(JSON.stringify(request),'utf8').toString('base64');if(payload.length>32768)return false;
  // Cancellation or timeout never retries. Native deletion may have already
  // committed only the exact captured staging file; uncertain result is false.
  return await new Promise<boolean>(resolve=>{
   if(signal?.aborted){resolve(false);return;}
   const child=execFile(exe,['-NoLogo','-NoProfile','-NonInteractive','-EncodedCommand',encoded],{windowsHide:true,timeout:30_000,maxBuffer:16*1024,encoding:'utf8',signal},(error,stdout)=>resolve(!error&&!signal?.aborted&&stdout.trim()==='true'));
   if(!child.stdin){child.kill();resolve(false);return;}
   child.stdin.on('error',()=>{child.kill();resolve(false);});child.stdin.end(assembly.base64+'\n'+payload+'\n','ascii');
  });
 }catch{return false;}
}
