import fs from 'node:fs/promises';
import type {BigIntStats} from 'node:fs';
import path from 'node:path';
import {performance} from 'node:perf_hooks';
import {createHash,randomUUID} from 'node:crypto';
import {allowsModel,modelUrl,selectModel,MODEL_CATALOG,findCuratedModel,isManagedModelReady,type CuratedModel,type ModelBudget,type CalibrationResult,type SetupProgress} from '../shared/assistantModelCatalog';
import type {PickedModel} from './localAssistantRunner';
import type {CleanupHandleOps} from './updateCleanup';
import {assistantCleanupOps} from './assistantCleanupOps';
import {removeCapturedAssistantFile} from './assistantTemp';
const check=(signal:AbortSignal)=>{if(signal.aborted)throw new Error('Остановлено.');};
const yieldTask=()=>new Promise<void>(r=>setImmediate(r));
/** At most 8 MiB + sixteen tiny chunks. No identifiers, external I/O or persistent benchmark data. */
export async function calibrateModel(budget:()=>ModelBudget,signal:AbortSignal):Promise<CalibrationResult>{
 check(signal);const initial=budget();if(initial.freeBytes<3*1024**3||initial.threads<2)return selectModel(initial,0);
 const block=new Uint32Array(2*1024*1024),start=performance.now();let checksum=0;
 for(let k=0;k<16;k++){check(signal);const offset=k*131072;for(let i=offset;i<offset+131072;i++){const value=Math.imul(i^k,2654435761)>>>0;block[i]=value;checksum=(checksum+block[i])>>>0;}await yieldTask();if(performance.now()-start>250)return selectModel(budget(),251);}
 check(signal);void checksum;return selectModel(budget(),performance.now()-start);
}
// Only fixed public initial model URL and these documented HF delivery hosts.
const DELIVERY_HOSTS=new Set(['us.aws.cdn.hf.co','eu.aws.cdn.hf.co','cas-bridge.xethub.hf.co','cdn-lfs.huggingface.co','cdn-lfs-us-1.hf.co']);
export function safeModelRedirect(from:string,location:string):string{
 const next=new URL(location,from);if(next.protocol!=='https:'||next.username||next.password||next.port||!DELIVERY_HOSTS.has(next.hostname)||next.hash)throw new Error('Неизвестный адрес загрузки модели. Выберите локальный файл.');return next.href;
}
export type ModelFetch=(url:string,init:RequestInit)=>Promise<Response>;
const samePath=(a:string,b:string)=>process.platform==='win32'?a.toLowerCase()===b.toLowerCase():a===b;
const sameId=(a:BigIntStats,b:BigIntStats)=>a.dev===b.dev&&a.ino===b.ino;
const sameFile=(a:BigIntStats,b:BigIntStats)=>sameId(a,b)&&a.size===b.size&&a.mtimeNs===b.mtimeNs&&a.ctimeNs===b.ctimeNs&&a.nlink===1n&&b.nlink===1n;
interface CacheRoot {root:string;id:BigIntStats}
async function dir(root:string):Promise<CacheRoot>{
 // The application data parent can have a Windows short-name/known-folder alias.
 // Canonicalize that trusted parent, not the managed child (which must never be a link).
 const absolute=path.resolve(root),parent=path.dirname(absolute);await fs.mkdir(parent,{recursive:true});
 const expected=path.join(await fs.realpath(parent),path.basename(absolute));await fs.mkdir(absolute,{recursive:true});
 const st=await fs.lstat(absolute,{bigint:true});if(!st.isDirectory()||st.isSymbolicLink()||!samePath(await fs.realpath(absolute),expected))throw new Error('Папка моделей не является обычной локальной папкой.');return {root:expected,id:st};
}
async function checkRoot(c:CacheRoot):Promise<void>{const s=await fs.lstat(c.root,{bigint:true});if(!s.isDirectory()||s.isSymbolicLink()||!sameId(s,c.id)||!samePath(await fs.realpath(c.root),c.root))throw Error('Папка моделей изменилась.');}
async function ordinary(c:CacheRoot,file:string):Promise<BigIntStats|null>{await checkRoot(c);if(!samePath(path.dirname(file),c.root))throw Error('Небезопасный путь модели.');const stat=await fs.lstat(file,{bigint:true}).catch((e:NodeJS.ErrnoException)=>{if(e.code==='ENOENT')return null;throw e;});if(stat&&(!stat.isFile()||stat.isSymbolicLink()||stat.nlink!==1n||!samePath(await fs.realpath(file),file)))throw new Error('Файл модели не является обычным локальным файлом.');return stat;}
/** Hash using bounded chunks and abort. Verify a captured ordinary file by one descriptor. */
async function verify(c:CacheRoot,file:string,m:CuratedModel,signal:AbortSignal,expected?:BigIntStats):Promise<BigIntStats>{check(signal);const stat=await ordinary(c,file);if(!stat||stat.size!==BigInt(m.size)||(expected&&!sameFile(stat,expected)))throw new Error('Размер или файл модели изменился.');const fh=await fs.open(file,'r');try{const opened=await fh.stat({bigint:true});if(!sameFile(stat,opened))throw Error('Файл модели изменился.');const head=Buffer.alloc(4);await fh.read(head,0,4,0);if(head.toString('ascii')!=='GGUF')throw new Error('Неверный формат модели.');const hash=createHash('sha256');const chunk=Buffer.allocUnsafe(Math.min(1024*1024,m.size));for(let offset=0;offset<m.size;){check(signal);const r=await fh.read(chunk,0,Math.min(chunk.length,m.size-offset),offset);if(!r.bytesRead)throw Error('Файл модели изменился.');hash.update(chunk.subarray(0,r.bytesRead));offset+=r.bytesRead;}if(hash.digest('hex')!==m.sha256)throw Error('Контрольная сумма модели не совпадает.');const final=await ordinary(c,file);if(!final||!sameFile(stat,final)||!sameFile(stat,await fh.stat({bigint:true})))throw Error('Файл модели изменился.');return final;}finally{await fh.close();}}
export function responseOffset(status:number,range:string|null,length:string|null,offset:number,size:number):number{
 if(status===206&&range===`bytes ${offset}-${size-1}/${size}`&&length===String(size-offset))return offset;
 if(status===200&&length===String(size))return 0;
 throw new Error('Сервер не подтвердил точный размер загрузки.');
}
export async function downloadCuratedModel(root:string,m:CuratedModel,budget:()=>ModelBudget,signal:AbortSignal,progress:(p:SetupProgress)=>void,transport:ModelFetch=fetch,cleanup:CleanupHandleOps=assistantCleanupOps):Promise<PickedModel>{
 check(signal);if(!allowsModel(budget(),m))throw new Error('Недостаточно свободной памяти или места для модели.');const c=await dir(root);
 const final=path.join(c.root,m.file),partial=final+'.part';const picked={path:final,name:m.file,size:m.size,digest:m.sha256};
 if(await ordinary(c,final)){progress({phase:'verifying'});await verify(c,final,m,signal);return picked;}
 const previous=await ordinary(c,partial);let captured=previous;let offset=Number(previous?.size??0n);if(!Number.isSafeInteger(offset)||offset>m.size)throw Error('Размер незавершённой загрузки превышен.');
 if(offset<m.size){
  const headers:Record<string,string>={'Accept-Encoding':'identity','Cache-Control':'no-cache'};if(offset)headers.Range=`bytes=${offset}-`;
  let url=modelUrl(m);let response:Response|null=null;
  for(let n=0;n<3;n++){check(signal);response=await transport(url,{method:'GET',redirect:'manual',credentials:'omit',headers,signal});
   if(![301,302,303,307,308].includes(response.status))break;
   const location=response.headers.get('location');await response.body?.cancel();if(!location)throw Error('Неизвестный адрес модели.');url=safeModelRedirect(url,location);response=null;
  }
  if(!response?.body)throw Error('Модель недоступна.');
  try{
   if(response.headers.get('content-encoding')&&!/^identity$/i.test(response.headers.get('content-encoding')!))throw Error('Неожиданный формат передачи.');
   const begin=responseOffset(response.status,response.headers.get('content-range'),response.headers.get('content-length'),offset,m.size);check(signal);const current=await ordinary(c,partial);if(previous?(!current||!sameFile(previous,current)):current!==null)throw Error('Незавершённая загрузка изменилась.');
   const fh=await fs.open(partial,previous?'r+':'wx',0o600);try{const st=await fh.stat({bigint:true}),named=await ordinary(c,partial);if(!named||!sameFile(named,st)||!st.isFile()||st.nlink!==1n||st.size!==BigInt(offset)||(previous&&!sameFile(previous,st)))throw Error('Незавершённая загрузка изменилась.');if(begin===0&&offset)await fh.truncate(0);offset=begin;progress({phase:'downloading',received:offset,total:m.size});
    const reader=response.body.getReader();try{while(true){check(signal);const {done,value}=await reader.read();if(done)break;if(!value||offset+value.length>m.size)throw Error('Превышен допустимый размер модели.');for(let pos=0;pos<value.length;){check(signal);const w=await fh.write(value,pos,value.length-pos,offset);if(!w.bytesWritten)throw Error('Не удалось записать модель.');pos+=w.bytesWritten;offset+=w.bytesWritten;}progress({phase:'downloading',received:offset,total:m.size});}await fh.sync();captured=await fh.stat({bigint:true});}finally{await reader.cancel().catch(()=>undefined);reader.releaseLock();}
   }finally{await fh.close();}
  }finally{await response.body.cancel().catch(()=>undefined);}
 }
 check(signal);if(offset!==m.size||!captured)throw Error('Загрузка прервана. Можно продолжить позже.');progress({phase:'verifying'});
 let verified:BigIntStats;
 try{verified=await verify(c,partial,m,signal,captured);}catch(e){if(!signal.aborted)await removeCapturedAssistantFile(c.root,c.id,partial,captured,cleanup);throw e;}
 check(signal);const remaining=budget();if(!allowsModel({...remaining,freeDiskBytes:remaining.freeDiskBytes+m.size},m))throw Error('После загрузки осталось недостаточно ресурсов.');if(await ordinary(c,final))throw Error('Файл модели изменился; повторите выбор.');
 // Exclusive publish avoids replacing a raced-in unrelated path. Copy only captured
 // verified bytes via held descriptors; verify the new final file independently.
 const source=await fs.open(partial,'r');let finalStamp:BigIntStats|null=null;try{try{
  if(!sameFile(verified,await source.stat({bigint:true})))throw Error('Незавершённая загрузка изменилась.');await checkRoot(c);
  const dest=await fs.open(final,'wx+',0o600);let owned:BigIntStats|null=null;try{const initial=await dest.stat({bigint:true}),named=await ordinary(c,final);if(!named||!sameFile(initial,named)||initial.size!==0n)throw Error('Файл модели изменился.');owned=initial;const bytes=Buffer.allocUnsafe(Math.min(1024*1024,m.size));let pos=0;while(pos<m.size){check(signal);const read=await source.read(bytes,0,Math.min(bytes.length,m.size-pos),pos);if(!read.bytesRead)throw Error('Файл модели изменился.');let n=0;while(n<read.bytesRead){const w=await dest.write(bytes,n,read.bytesRead-n,pos+n);if(!w.bytesWritten)throw Error('Не удалось записать модель.');n+=w.bytesWritten;}pos+=read.bytesRead;}await dest.sync();}finally{if(owned){const stamp=await dest.stat({bigint:true}).catch(()=>null);if(stamp&&sameId(owned,stamp))finalStamp=stamp;}await dest.close();}
 }finally{await source.close();}
 if(!finalStamp)throw Error('Модель не завершена.');await verify(c,final,m,signal,finalStamp);
 }catch(e){if(finalStamp)await removeCapturedAssistantFile(c.root,c.id,final,finalStamp,cleanup);throw e;}
 if(!await removeCapturedAssistantFile(c.root,c.id,partial,verified,cleanup))throw Error('Не удалось безопасно очистить временную копию; файлы оставлены.');check(signal);return picked;
}
/** Only public catalog id as an install preference; no timing, device ID or account data. */
export async function readModelPreference(root:string):Promise<CuratedModel['id']|null>{
 try{const c=await dir(root),file=path.join(c.root,'selection.json'),st=await ordinary(c,file);if(!st||st.size>256n)return null;const fh=await fs.open(file,'r');try{if(!sameFile(st,await fh.stat({bigint:true})))return null;const data=Buffer.alloc(Number(st.size));const read=await fh.read(data,0,data.length,0);if(read.bytesRead!==data.length||!sameFile(st,await fh.stat({bigint:true})))return null;const p=JSON.parse(data.toString('utf8'));return p?.version===1&&isManagedModelReady(p.id)?findCuratedModel(p.id)?.id??null:null;}finally{await fh.close();}}catch{return null;}
}
export async function saveModelPreference(root:string,id:CuratedModel['id']|null):Promise<void>{
 const c=await dir(root),file=path.join(c.root,'selection.json'),old=await ordinary(c,file);if(old&&old.size>256n)throw Error('Настройки модели повреждены.');
 const temp=path.join(c.root,'selection-'+randomUUID()+'.tmp'),fh=await fs.open(temp,'wx+',0o600);let stamp:BigIntStats;try{const s=await fh.stat({bigint:true}),named=await ordinary(c,temp);if(!named||!sameFile(s,named))throw Error('Настройки модели изменились.');await fh.writeFile(JSON.stringify({version:1,id}));await fh.sync();stamp=await fh.stat({bigint:true});}finally{await fh.close();}
 const current=await ordinary(c,file),now=await ordinary(c,temp);if(!now||!sameFile(now,stamp)||(old?(!current||!sameFile(old,current)):current!==null))throw Error('Настройки модели изменились.');await fs.rename(temp,file);
}
/** Called only after explicit native confirmation of replacing a captured managed cache. */
export async function removeOtherCurated(root:string,keep:CuratedModel,signal:AbortSignal,cleanup:CleanupHandleOps=assistantCleanupOps):Promise<void>{
 const c=await dir(root);for(const old of MODEL_CATALOG){if(old.id===keep.id||!isManagedModelReady(old.id))continue;for(const name of [old.file,old.file+'.part']){check(signal);const f=path.join(c.root,name),captured=await ordinary(c,f);if(captured&&!await removeCapturedAssistantFile(c.root,c.id,f,captured,cleanup))throw Error('Не удалось безопасно удалить предыдущую модель; файл оставлен.');}}
}
