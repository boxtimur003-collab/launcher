/** Reversible synthetic-only observer of the exact native adapter. No changes
 * to its request, timeout, trusted executable, validation or returned boolean. */
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const original=await fs.readFile(path.join(root,'src/main/assistantCleanupNative.ts'),'utf8');
assert.equal(createHash('sha256').update(original).digest('hex'),'e84f5079c6e31ec19c141b859172e77597de44cc48f9a81fc269f1553b32982e');
const trace=`[Console]::Error.WriteLine('QA_PS_ENTER')`;
const replacements=[
 ["$assemblyLine = [Console]::In.ReadLine()",trace+"\n$assemblyLine = [Console]::In.ReadLine()\n[Console]::Error.WriteLine('QA_PS_ASSEMBLY_LINE')"],
 ["$requestLine = [Console]::In.ReadLine()","$requestLine = [Console]::In.ReadLine()\n[Console]::Error.WriteLine('QA_PS_REQUEST_LINE')"],
 ["$assemblyBytes = [Convert]::FromBase64String($assemblyLine)","[Console]::Error.WriteLine('QA_PS_EOF_CONFIRMED')\n$assemblyBytes = [Convert]::FromBase64String($assemblyLine)"],
 ["$assembly = [Reflection.Assembly]::Load($assemblyBytes)","[Console]::Error.WriteLine('QA_PS_DIGEST_VERIFIED')\n$assembly = [Reflection.Assembly]::Load($assemblyBytes)\n[Console]::Error.WriteLine('QA_PS_ASSEMBLY_LOADED')"],
 ["$req = ConvertFrom-Json ([Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($requestLine)))","[Console]::Error.WriteLine('QA_PS_METHOD_RESOLVED')\n$req = ConvertFrom-Json ([Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($requestLine)))\n[Console]::Error.WriteLine('QA_PS_REQUEST_PARSED')"],
 ["$result = $method.Invoke($null,[object[]]@($req.root,$req.file,$req.rootDev,$req.rootIno,$req.fileDev,$req.fileIno,$req.size,$req.birth,$req.mtime,$req.ctime))","[Console]::Error.WriteLine('QA_PS_NATIVE_BEGIN')\n$result = $method.Invoke($null,[object[]]@($req.root,$req.file,$req.rootDev,$req.rootIno,$req.fileDev,$req.fileIno,$req.size,$req.birth,$req.mtime,$req.ctime))\n[Console]::Error.WriteLine('QA_PS_NATIVE_RETURN')"],
 ["if ($result) { [Console]::WriteLine('true') } else { [Console]::WriteLine('false') }","if ($result) { [Console]::WriteLine('true') } else { [Console]::WriteLine('false') }\n[Console]::Error.WriteLine('QA_PS_OUTPUT_WRITTEN')"],
 ["   const child=execFile(exe,['-NoLogo','-NoProfile','-NonInteractive','-EncodedCommand',encoded],{windowsHide:true,timeout:30_000,maxBuffer:16*1024,encoding:'utf8',signal},(error,stdout)=>resolve(!error&&!signal?.aborted&&stdout.trim()==='true'));",`   const qaStart=Date.now();console.log('QA_NATIVE_EXEC_START');
   const child=execFile(exe,['-NoLogo','-NoProfile','-NonInteractive','-EncodedCommand',encoded],{windowsHide:true,timeout:30_000,maxBuffer:16*1024,encoding:'utf8',signal},(error,stdout,stderr)=>{
    const markers=String(stderr).split(/\\r?\\n/).map(x=>x.trim()).filter(x=>/^QA_PS_(?:ENTER|ASSEMBLY_LINE|REQUEST_LINE|EOF_CONFIRMED|DIGEST_VERIFIED|ASSEMBLY_LOADED|METHOD_RESOLVED|REQUEST_PARSED|NATIVE_BEGIN|NATIVE_RETURN|OUTPUT_WRITTEN)$/.test(x)).slice(0,20);
    const safeCode=(x:unknown)=>typeof x==='number'?x:typeof x==='string'&&/^[A-Z0-9_]{1,30}$/.test(x)?x:null;
    const kinds=String(stderr).match(/\\b(?:ParserError|MethodInvocationException|RuntimeException|InvalidOperation|ResourceUnavailable|PSSecurityException|UnauthorizedAccessException|CommandNotFoundException)\\b/g)??[];
    const ok=!error&&!signal?.aborted&&stdout.trim()==='true';
    console.log('QA_NATIVE_EXEC_RESULT',JSON.stringify({elapsedMs:Date.now()-qaStart,ok,code:safeCode(error?.code),killed:error?.killed===true,signal:safeCode(error?.signal),markers,kinds:[...new Set(kinds)].slice(0,10),stdoutBoolean:/^(true|false)$/.test(stdout.trim())?stdout.trim():null}));
    resolve(ok);
   });`],
 ["   if(!child.stdin){child.kill();resolve(false);return;}","   if(!child.stdin){console.log('QA_NATIVE_NO_STDIN');child.kill();resolve(false);return;}"],
 ["   child.stdin.on('error',()=>{child.kill();resolve(false);});child.stdin.end(assembly.base64+'\\n'+payload+'\\n','ascii');","   child.stdin.on('error',()=>{console.log('QA_NATIVE_STDIN_ERROR');child.kill();resolve(false);});child.stdin.once('finish',()=>console.log('QA_NATIVE_STDIN_FINISH'));child.stdin.once('close',()=>console.log('QA_NATIVE_STDIN_CLOSE'));child.stdin.end(assembly.base64+'\\n'+payload+'\\n','ascii');"],
];
let generated=original;for(const [a,b] of replacements){assert.equal(generated.split(a).length,2,a);generated=generated.replace(a,b);}let reverse=generated;for(const [a,b] of [...replacements].reverse()){assert.equal(reverse.split(b).length,2,b);reverse=reverse.replace(b,a);}assert.equal(reverse,original);
await fs.writeFile(path.join(root,'src/main/assistantCleanupNative-qa.ts'),generated,{flag:'wx'});
console.log('Exact native adapter trace generated reversibly; command, 30s timeout and native helper unchanged.');
