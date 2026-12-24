import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { CleanupHandleOps,NativeCleanupFile } from './updateCleanup';
import { WINDOWS_CLEANUP_SCRIPT } from './windowsCleanupScript';
const limit=20;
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
 const encoded=Buffer.from(WINDOWS_CLEANUP_SCRIPT,'utf16le').toString('base64');
 return new Promise((resolve,reject)=>{
  const child=execFile(executable,['-NoLogo','-NoProfile','-NonInteractive','-EncodedCommand',encoded],
   {windowsHide:true,timeout:30_000,maxBuffer:128*1024,encoding:'utf8'},(error,stdout)=>{
    if(error){reject(Error('Безопасная проверка очистки Windows не завершилась. Файлы не удаляются обходным способом.'));return;}
    try{const parsed=JSON.parse(stdout);if(!Array.isArray(parsed)||parsed.length!==count)throw Error();resolve(parsed);}
    catch{reject(Error('Не удалось подтвердить результат очистки Windows.'));}
   });
  child.stdin?.on('error',()=>undefined);
  child.stdin?.end(Buffer.from(JSON.stringify(payload),'utf8').toString('base64'),'ascii');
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
