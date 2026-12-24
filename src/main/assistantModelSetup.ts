import fs from 'node:fs/promises';
import type {Stats} from 'node:fs';
import path from 'node:path';
import {performance} from 'node:perf_hooks';
import {createHash,randomUUID} from 'node:crypto';
import {allowsModel,modelUrl,selectModel,MODEL_CATALOG,findCuratedModel,type CuratedModel,type ModelBudget,type CalibrationResult,type SetupProgress} from '../shared/assistantModelCatalog';
import type {PickedModel} from './localAssistantRunner';
const check=(signal:AbortSignal)=>{if(signal.aborted)throw new Error('Остановлено.');};
const yieldTask=()=>new Promise<void>(r=>setImmediate(r));
/** At most 8 MiB + sixteen tiny chunks. No identifiers, external I/O or persistent benchmark data. */
export async function calibrateModel(budget:()=>ModelBudget,signal:AbortSignal):Promise<CalibrationResult>{
 check(signal);const initial=budget();if(initial.freeBytes<3*1024**3||initial.threads<2)return selectModel(initial,0);
 const block=new Uint32Array(2*1024*1024),start=performance.now();let checksum=0;
 for(let k=0;k<16;k++){check(signal);const offset=k*131072;for(let i=offset;i<offset+131072;i++){const value=Math.imul(i^k,2654435761)>>>0;block[i]=value;checksum=(checksum+block[i])>>>0;}await yieldTask();if(performance.now()-start>250)return selectModel(budget(),251);}
 check(signal);void checksum;return selectModel(budget(),performance.now()-start);
}
// Official pinned publisher can redirect the byte stream to these documented HF delivery hosts.
// Never accept renderer-provided URLs, auth headers, cookies, credentials or arbitrary redirects.
const DELIVERY_HOSTS=new Set(['us.aws.cdn.hf.co','eu.aws.cdn.hf.co','cas-bridge.xethub.hf.co','cdn-lfs.huggingface.co','cdn-lfs-us-1.hf.co']);
export function safeModelRedirect(from:string,location:string):string{
 const next=new URL(location,from);if(next.protocol!=='https:'||next.username||next.password||next.port||!DELIVERY_HOSTS.has(next.hostname)||next.hash)throw new Error('Неизвестный адрес загрузки модели. Выберите локальный файл.');return next.href;
}
export type ModelFetch=(url:string,init:RequestInit)=>Promise<Response>;
const samePath=(a:string,b:string)=>process.platform==='win32'?a.toLowerCase()===b.toLowerCase():a===b;
async function dir(root:string):Promise<void>{
 // The application data parent can have a Windows short-name/known-folder alias.
 // Canonicalize that trusted parent, not the managed child (which must never be a link).
 const absolute=path.resolve(root),parent=path.dirname(absolute);await fs.mkdir(parent,{recursive:true});
 const expected=path.join(await fs.realpath(parent),path.basename(absolute));await fs.mkdir(absolute,{recursive:true});
 const st=await fs.lstat(absolute);if(!st.isDirectory()||st.isSymbolicLink()||!samePath(await fs.realpath(absolute),expected))throw new Error('Папка моделей не является обычной локальной папкой.');
}
async function ordinary(file:string):Promise<Stats|null>{const stat=await fs.lstat(file).catch((e:NodeJS.ErrnoException)=>{if(e.code==='ENOENT')return null;throw e;});if(stat&&(!stat.isFile()||stat.isSymbolicLink()||stat.nlink!==1))throw new Error('Файл модели не является обычным локальным файлом.');return stat;}
/** Hash using bounded chunks and abort. Only curated files, nothing else. */
async function verify(file:string,m:CuratedModel,signal:AbortSignal):Promise<void>{check(signal);const stat=await ordinary(file);if(!stat||stat.size!==m.size)throw new Error('Размер модели не совпадает.');const fh=await fs.open(file,'r');try{const head=Buffer.alloc(4);await fh.read(head,0,4,0);if(head.toString('ascii')!=='GGUF')throw new Error('Неверный формат модели.');const hash=createHash('sha256');for(let offset=0;offset<m.size;){check(signal);const chunk=Buffer.allocUnsafe(Math.min(1024*1024,m.size-offset));const r=await fh.read(chunk,0,chunk.length,offset);if(!r.bytesRead)throw Error('Файл модели изменился.');hash.update(chunk.subarray(0,r.bytesRead));offset+=r.bytesRead;}if(hash.digest('hex')!==m.sha256)throw Error('Контрольная сумма модели не совпадает.');}finally{await fh.close();}}
export function responseOffset(status:number,range:string|null,length:string|null,offset:number,size:number):number{
 if(status===206&&range===`bytes ${offset}-${size-1}/${size}`&&length===String(size-offset))return offset;
 if(status===200&&length===String(size))return 0; // provider ignored Range; safely restart this same curated partial
 throw new Error('Сервер не подтвердил точный размер загрузки.');
}
export async function downloadCuratedModel(root:string,m:CuratedModel,budget:()=>ModelBudget,signal:AbortSignal,progress:(p:SetupProgress)=>void,transport:ModelFetch=fetch):Promise<PickedModel>{
 check(signal);if(!allowsModel(budget(),m))throw new Error('Недостаточно свободной памяти или места для модели.');await dir(root);
 const final=path.join(root,m.file),partial=final+'.part';const picked={path:final,name:m.file,size:m.size,digest:m.sha256};
 if(await ordinary(final)){progress({phase:'verifying'});await verify(final,m,signal);return picked;}
 const previous=await ordinary(partial);let offset=previous?.size??0;if(offset>m.size)throw Error('Размер незавершённой загрузки превышен.');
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
   const begin=responseOffset(response.status,response.headers.get('content-range'),response.headers.get('content-length'),offset,m.size);check(signal);
   const fh=await fs.open(partial,previous?'r+':'wx',0o600);try{const st=await fh.stat();if(!st.isFile()||st.nlink!==1||st.size!==offset)throw Error('Незавершённая загрузка изменилась.');if(begin===0&&offset)await fh.truncate(0);offset=begin;progress({phase:'downloading',received:offset,total:m.size});
    const reader=response.body.getReader();try{while(true){check(signal);const {done,value}=await reader.read();if(done)break;if(!value||offset+value.length>m.size)throw Error('Превышен допустимый размер модели.');for(let pos=0;pos<value.length;){check(signal);const w=await fh.write(value,pos,value.length-pos,offset);if(!w.bytesWritten)throw Error('Не удалось записать модель.');pos+=w.bytesWritten;offset+=w.bytesWritten;}progress({phase:'downloading',received:offset,total:m.size});}await fh.sync();}finally{await reader.cancel().catch(()=>undefined);reader.releaseLock();}
   }finally{await fh.close();}
  }finally{await response.body.cancel().catch(()=>undefined);}
 }
 check(signal);if(offset!==m.size)throw Error('Загрузка прервана. Можно продолжить позже.');progress({phase:'verifying'});
 try{await verify(partial,m,signal);}catch(e){if(!signal.aborted){await ordinary(partial);await fs.unlink(partial).catch(()=>undefined);}throw e;}
 check(signal);const remaining=budget();if(!allowsModel({...remaining,freeDiskBytes:remaining.freeDiskBytes+m.size},m))throw Error('После загрузки осталось недостаточно ресурсов.');if(await ordinary(final))throw Error('Файл модели изменился; повторите выбор.');
 // The partial is private application cache; no user-selected files are overwritten.
 await fs.rename(partial,final);check(signal);return picked;
}

/** Only public catalog id as an install preference; no timing, device ID or account data. */
export async function readModelPreference(root:string):Promise<CuratedModel['id']|null>{
 try{await dir(root);const file=path.join(root,'selection.json'),st=await ordinary(file);if(!st||st.size>256)return null;const p=JSON.parse(await fs.readFile(file,'utf8'));return p?.version===1?findCuratedModel(p.id)?.id??null:null;}catch{return null;}
}
export async function saveModelPreference(root:string,id:CuratedModel['id']|null):Promise<void>{
 await dir(root);const file=path.join(root,'selection.json');await ordinary(file);
 if(id===null){await fs.unlink(file).catch((e:NodeJS.ErrnoException)=>{if(e.code!=='ENOENT')throw e;});return;}
 const temp=path.join(root,'selection-'+randomUUID()+'.tmp');try{await fs.writeFile(temp,JSON.stringify({version:1,id}),{flag:'wx',mode:0o600});await fs.rename(temp,file);}finally{await fs.unlink(temp).catch(()=>undefined);}
}
/** Called only after explicit native confirmation of replacing the managed cache. Never touch manually selected files. */
export async function removeOtherCurated(root:string,keep:CuratedModel,signal:AbortSignal):Promise<void>{
 await dir(root);for(const old of MODEL_CATALOG){if(old.id===keep.id)continue;for(const name of [old.file,old.file+'.part']){check(signal);const f=path.join(root,name);if(await ordinary(f))await fs.unlink(f);}}
}
