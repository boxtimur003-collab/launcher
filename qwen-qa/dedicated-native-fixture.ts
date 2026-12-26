/** Synthetic dedicated helper adapter only. Requires separately verified
 * installed-package provenance before any production integration. */
import {execFile} from 'node:child_process';
import fs from 'node:fs/promises';
import type {BigIntStats} from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {capturedAssistantRequest} from '../src/main/assistantCleanupNative';
import {assertQaInvocation} from '../src/main/qaGuard';
declare const __TIMOR_QA_DEDICATED_HELPER_SHA256__:string;
const same=(a:string,b:string)=>a.toLowerCase()===b.toLowerCase();
const exact=(a:BigIntStats,b:BigIntStats)=>a.dev===b.dev&&a.ino===b.ino&&a.size===b.size&&a.mtimeNs===b.mtimeNs&&a.ctimeNs===b.ctimeNs&&a.nlink===1n&&b.nlink===1n;
export function encodeCaptured(root:string,rootId:BigIntStats,file:string,stamp:BigIntStats):Buffer|null{
 const req=capturedAssistantRequest(root,rootId,file,stamp);if(!req)return null;
 const fields=[req.root,req.file,req.rootDev,req.rootIno,req.fileDev,req.fileIno,req.size,req.birth,req.mtime,req.ctime],chunks=[Buffer.from('TAFC0001','ascii')];
 for(let i=0;i<fields.length;i++){const bytes=Buffer.from(fields[i],'utf8'),max=i<2?16384:20;if(bytes.length<1||bytes.length>max||bytes.toString('utf8')!==fields[i])return null;const length=Buffer.alloc(4);length.writeInt32LE(bytes.length);chunks.push(length,bytes);}
 return Buffer.concat(chunks);
}
export async function invokeDedicated(runtime:string,payload:Buffer,signal?:AbortSignal):Promise<'removed'|'refused'|'uncertain'>{
 if(process.platform!=='win32'||process.arch!=='x64'||signal?.aborted)return 'uncertain';
 try{
  assertQaInvocation();
  const stage=process.env.QWEN_NATIVE_QA_STAGE,runner=process.env.QWEN_NATIVE_QA_RUNNER_TEMP;if(!stage||!runner||!same(runtime,path.join(stage,'runtime')))return 'uncertain';
  const rel=path.relative(runner,runtime);if(!rel||path.isAbsolute(rel)||rel==='..'||rel.startsWith('..'+path.sep))return 'uncertain';
  const resources=path.join(runtime,'resources'),exe=path.join(resources,'TimorAssistantCleanup.exe');
  for(const p of [runtime,resources]){const st=await fs.lstat(p);if(!st.isDirectory()||st.isSymbolicLink()||!same(await fs.realpath(p),p))return 'uncertain';}
  const st=await fs.lstat(exe,{bigint:true});if(!st.isFile()||st.isSymbolicLink()||st.nlink!==1n||st.size<1024n||st.size>65536n||!same(await fs.realpath(exe),exe))return 'uncertain';
  const handle=await fs.open(exe,'r');try{const before=await handle.stat({bigint:true});if(!exact(st,before))return 'uncertain';const bytes=await handle.readFile();if(createHash('sha256').update(bytes).digest('hex')!==__TIMOR_QA_DEDICATED_HELPER_SHA256__||!exact(before,await handle.stat({bigint:true})))return 'uncertain';}finally{await handle.close();}
  if(!exact(st,await fs.lstat(exe,{bigint:true}))||signal?.aborted||payload.length>33000)return 'uncertain';
  return await new Promise<'removed'|'refused'|'uncertain'>(resolve=>{
   if(signal?.aborted){resolve('uncertain');return;}
   const started=Date.now();console.log('QA_DEDICATED_EXEC_START',JSON.stringify({stdinBytes:payload.length}));
   const child=execFile(exe,[],{cwd:runtime,windowsHide:true,timeout:30_000,maxBuffer:16*1024,encoding:'utf8',signal},(error,stdout)=>{
    const ok=!error&&!signal?.aborted&&stdout.trim()==='true';console.log('QA_DEDICATED_EXEC_RESULT',JSON.stringify({elapsedMs:Date.now()-started,ok,code:typeof error?.code==='number'||typeof error?.code==='string'&&/^[A-Z0-9_]{1,30}$/.test(error.code)?error.code:null,killed:error?.killed===true,stdoutBoolean:/^(true|false)$/.test(stdout.trim())?stdout.trim():null}));resolve(ok?'removed':!error&&!signal?.aborted&&stdout.trim()==='false'?'refused':'uncertain');
   });
   if(!child.stdin){child.kill();resolve('uncertain');return;}
   child.stdin.on('error',()=>{child.kill();resolve('uncertain');});child.stdin.once('finish',()=>console.log('QA_DEDICATED_STDIN_FINISH',Date.now()-started));child.stdin.end(payload);
  });
 }catch{return 'uncertain';}
}
