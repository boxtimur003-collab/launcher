import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import type { CleanupHandleOps,NativeCleanupFile } from './updateCleanup';
import { WINDOWS_CLEANUP_SCRIPT } from './windowsCleanupScript';
declare const __TIMOR_WINDOWS_CLEANUP_ASSEMBLY__: string;
declare const __TIMOR_WINDOWS_CLEANUP_ASSEMBLY_SHA256__: string;
const limit=20;
function embeddedCleanup():{base64:string;sha:string}{
 const base64=typeof __TIMOR_WINDOWS_CLEANUP_ASSEMBLY__==='string'?__TIMOR_WINDOWS_CLEANUP_ASSEMBLY__:'';
 const sha=typeof __TIMOR_WINDOWS_CLEANUP_ASSEMBLY_SHA256__==='string'?__TIMOR_WINDOWS_CLEANUP_ASSEMBLY_SHA256__:'';
 if(!base64||base64.length>87384||!/^[a-f0-9]{64}$/.test(sha))throw Error('Проверенный компонент очистки не включён в сборку.');
 const data=Buffer.from(base64,'base64');
 if(data.length<1024||data.length>65536||data.toString('base64')!==base64||createHash('sha256').update(data).digest('hex')!==sha)throw Error('Компонент очистки Windows повреждён.');
 return {base64,sha};
}
const same=(a:string,b:string)=>path.normalize(a).toLowerCase()===path.normalize(b).toLowerCase();
async function run(payload:{op:'inspect';paths:readonly string[]}|{op:'remove';files:readonly NativeCleanupFile[]}):Promise<unknown[]>{
 if(process.platform!=='win32')throw Error('Очистка обновлений доступна только в Windows.');
 const root=process.env.SystemRoot;
 if(!root||!/^[A-Za-z]:\\/.test(root)||!same(path.resolve(root),root))throw Error('Не удалось безопасно найти системный компонент Windows.');
 const executable=path.join(root,'System32','WindowsPowerShell','v1.0','powershell.exe');
 try{
  const st=await fs.lstat(executable);
  if(st.isSymbolicLink()||!st.isFile()||!same(await fs.realpath(executable),executable))throw Error('unsafe');
 }catch{throw Error('Не удалось безопасно найти системный компонент Windows.');}
 const count=payload.op==='inspect'?payload.paths.length:payload.files.length;
 if(count>limit)throw Error('Слишком много файлов для одной проверки.');
 if(!count)return [];
 const embedded=embeddedCleanup();
 // Only a build-pinned lowercase hexadecimal SHA is inserted; requests and
 // assembly bytes travel over the private stdin pipe, never the command line.
 const marker='__TIMOR_EMBEDDED_CLEANUP_SHA256__';
 if(WINDOWS_CLEANUP_SCRIPT.split(marker).length!==2)throw Error('Неверный компонент очистки Windows.');
 const encoded=Buffer.from(WINDOWS_CLEANUP_SCRIPT.replace(marker,embedded.sha),'utf16le').toString('base64');
 const request=Buffer.from(JSON.stringify(payload),'utf8').toString('base64');
 if(request.length>4000000)throw Error('Слишком велик запрос очистки Windows.');
 return new Promise((resolve,reject)=>{
  const child=execFile(executable,['-NoLogo','-NoProfile','-NonInteractive','-EncodedCommand',encoded],
   {windowsHide:true,timeout:30_000,maxBuffer:128*1024,encoding:'utf8'},(error,stdout)=>{
    if(error){reject(Error('Безопасная проверка очистки Windows не завершилась. Файлы не удаляются обходным способом.'));return;}
    try{const parsed=JSON.parse(stdout);if(!Array.isArray(parsed)||parsed.length!==count)throw Error();resolve(parsed);}
    catch{reject(Error('Не удалось подтвердить результат очистки Windows.'));}
   });
  child.stdin?.on('error',()=>undefined);
  child.stdin?.end(embedded.base64+'\n'+request+'\n','ascii');
 });
}
/** Production always uses handle-bound native removal. No fallback to fs.rm. */
export const windowsCleanupOps:CleanupHandleOps={
 async inspect(paths){
  const values=await run({op:'inspect',paths});
  return values.map(v=>{
   const o=v as NativeCleanupFile|null;
   return o&&typeof o.path==='string'&&typeof o.fingerprint==='string'&&/^[0-9:]{10,180}$/.test(o.fingerprint)&&Number.isSafeInteger(o.size)&&o.size>=0?o:null;
  });
 },
 async remove(files){
  const values=await run({op:'remove',files});
  return values.map(v=>v===true);
 }
};
