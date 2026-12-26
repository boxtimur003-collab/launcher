/** Reversible synthetic-only observer of the exact native adapter. No changes
 * to its request, timeout, trusted executable, validation or returned boolean. */
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const original=await fs.readFile(path.join(root,'src/main/assistantCleanupNative.ts'),'utf8');
assert.equal(createHash('sha256').update(original).digest('hex'),'5e4caa2b287ac1456f95e8820f153c5ace27ee92ac7ea8872d5fc1f28c968039');
const replacements=[
 ["   const child=execFile(exe,['-NoLogo','-NoProfile','-NonInteractive','-EncodedCommand',encoded],{windowsHide:true,timeout:30_000,maxBuffer:16*1024,encoding:'utf8',signal},(error,stdout)=>resolve(!error&&!signal?.aborted&&stdout.trim()==='true'));",`   const qaStart=Date.now();console.log('QA_NATIVE_EXEC_START',JSON.stringify({commandLength:encoded.length,stdinLength:payload.length+1,assemblyBytes:data.length}));
   const child=execFile(exe,['-NoLogo','-NoProfile','-NonInteractive','-EncodedCommand',encoded],{windowsHide:true,timeout:30_000,maxBuffer:16*1024,encoding:'utf8',signal},(error,stdout,stderr)=>{
    const safeCode=(x:unknown)=>typeof x==='number'?x:typeof x==='string'&&/^[A-Z0-9_]{1,30}$/.test(x)?x:null;
    const kinds=String(stderr).match(/\\b(?:ParserError|MethodInvocationException|RuntimeException|InvalidOperation|ResourceUnavailable|PSSecurityException|UnauthorizedAccessException|CommandNotFoundException)\\b/g)??[];
    const ok=!error&&!signal?.aborted&&stdout.trim()==='true';
    console.log('QA_NATIVE_EXEC_RESULT',JSON.stringify({elapsedMs:Date.now()-qaStart,ok,code:safeCode(error?.code),killed:error?.killed===true,signal:safeCode(error?.signal),kinds:[...new Set(kinds)].slice(0,10),stdoutBoolean:/^(true|false)$/.test(stdout.trim())?stdout.trim():null}));resolve(ok);
   });`],
 ["   child.stdin.on('error',()=>{child.kill();resolve(false);});child.stdin.end(payload+'\\n','ascii');","   child.stdin.on('error',()=>{console.log('QA_NATIVE_STDIN_ERROR');child.kill();resolve(false);});child.stdin.once('finish',()=>console.log('QA_NATIVE_STDIN_FINISH',Date.now()-qaStart));child.stdin.once('close',()=>console.log('QA_NATIVE_STDIN_CLOSE',Date.now()-qaStart));child.stdin.end(payload+'\\n','ascii');"],
];
let generated=original;for(const [a,b] of replacements){assert.equal(generated.split(a).length,2,a);generated=generated.replace(a,b);}let reverse=generated;for(const [a,b] of [...replacements].reverse()){assert.equal(reverse.split(b).length,2,b);reverse=reverse.replace(b,a);}assert.equal(reverse,original);
await fs.writeFile(path.join(root,'src/main/assistantCleanupNative-qa.ts'),generated,{flag:'wx'});
console.log('Exact native adapter trace generated reversibly; command, 30s timeout and native helper unchanged.');
