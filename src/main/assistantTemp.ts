/** Confined inference staging. No startup scanning, recursive cleanup or path-unlink. */
import fsp,{type FileHandle} from 'node:fs/promises';
import type {BigIntStats} from 'node:fs';
import path from 'node:path';
import {randomUUID,createHash,timingSafeEqual} from 'node:crypto';
import {Readable} from 'node:stream';
import {assistantCleanupOps,type AssistantCleanupOps} from './assistantCleanupOps';
import {AssistantCleanupFailure} from './assistantInferenceDrain';
const samePath=(a:string,b:string)=>process.platform==='win32'?a.toLowerCase()===b.toLowerCase():a===b;
const sameId=(a:BigIntStats,b:BigIntStats)=>a.dev===b.dev&&a.ino===b.ino;
const sameFile=(a:BigIntStats,b:BigIntStats)=>sameId(a,b)&&a.size===b.size&&a.mtimeNs===b.mtimeNs&&a.ctimeNs===b.ctimeNs&&a.nlink===1n&&b.nlink===1n;
const checkedDir=async(p:string,expected?:BigIntStats):Promise<BigIntStats>=>{const s=await fsp.lstat(p,{bigint:true});if(!s.isDirectory()||s.isSymbolicLink()||!samePath(await fsp.realpath(p),p)||(expected&&!sameId(s,expected)))throw Error('Небезопасная временная папка модели.');return s;};
const checkedFile=async(p:string,expected:BigIntStats):Promise<void>=>{const s=await fsp.lstat(p,{bigint:true});if(!s.isFile()||s.isSymbolicLink()||!sameFile(s,expected)||!samePath(await fsp.realpath(p),p))throw Error('Временный файл модели изменился.');};
/** Captured file only: exact canonical direct child + unchanged single-link stamp,
 * then native Win32 final-open-handle verification/disposition. Never path unlink. */
export async function removeCapturedAssistantFile(root:string,rootId:BigIntStats,file:string,stamp:BigIntStats,ops:AssistantCleanupOps=assistantCleanupOps):Promise<boolean>{
 if(!samePath(path.dirname(file),root)||!stamp.isFile()||stamp.nlink!==1n)return false;
 try{await checkedDir(root,rootId);await checkedFile(file,stamp);if(ops.removeCaptured){if(!await ops.removeCaptured(root,rootId,file,stamp))return false;await checkedDir(root,rootId);return await fsp.lstat(file).then(()=>false,(e:NodeJS.ErrnoException)=>e.code==='ENOENT');}const [native]=await ops.inspect([file]);if(!native||!samePath(native.path,file)||BigInt(native.size)!==stamp.size)return false;await checkedDir(root,rootId);await checkedFile(file,stamp);const [removed]=await ops.remove([native]);return removed===true;}catch{return false;}
}
export interface AssistantTemp { readonly path:string; readonly handle:FileHandle; check():Promise<void>; seal(verified:VerifiedTemp):void; invalidate():void; dispose():Promise<boolean> }
interface VerifiedTemp {size:number;stamp:BigIntStats;chunks:readonly Buffer[]}
/** Windows last-write metadata may be unchanged until a writer closes.
 * Authenticate actual bytes without trusting timestamps, and never yield a failed chunk. */
async function readAuthenticatedChunk(handle:FileHandle,size:number,offset:number,digest:Buffer,signal?:AbortSignal):Promise<Buffer>{
 if(signal?.aborted)throw Error('ИИ остановлен.');
 const n=Math.min(1024*1024,size-offset);if(n<=0)throw Error('Файл модели изменился.');
 const buffer=Buffer.allocUnsafe(n);let read=0;
 while(read<n){if(signal?.aborted)throw Error('ИИ остановлен.');const {bytesRead}=await handle.read(buffer,read,n-read,offset+read);if(!bytesRead)throw Error('Файл модели изменился.');read+=bytesRead;}
 if(!timingSafeEqual(createHash('sha256').update(buffer).digest(),digest))throw Error('Файл модели изменился.');
 if(signal?.aborted)throw Error('ИИ остановлен.');return buffer;
}
async function authenticateSealed(handle:FileHandle,verified:VerifiedTemp):Promise<void>{
 let offset=0;for(const digest of verified.chunks){const chunk=await readAuthenticatedChunk(handle,verified.size,offset,digest);offset+=chunk.length;}
 if(offset!==verified.size)throw Error('Файл модели изменился.');
}
/** One uniquely owned ordinary flat file. Keep its descriptor from create through
 * copy/hash/serve. On uncertainty retain it; never sweep or delete by a fresh path. */
export async function createAssistantTemp(dataDir:string,bytes:number,ops:AssistantCleanupOps=assistantCleanupOps):Promise<AssistantTemp>{
 const parent=await fsp.realpath(dataDir),parentId=await checkedDir(parent);const base=path.join(parent,'assistant-temp');
 await fsp.mkdir(base).catch((e:NodeJS.ErrnoException)=>{if(e.code!=='EEXIST')throw e;});const baseId=await checkedDir(base);await checkedDir(parent,parentId);
 const disk=await fsp.statfs(base);if(disk.bavail*disk.bsize<bytes+1024**3)throw Error('Недостаточно места для временной проверенной копии модели.');
 const filename=path.join(base,'inference-'+randomUUID()+'.gguf');await checkedDir(base,baseId);
 const handle=await fsp.open(filename,'wx+',0o600);let owned:BigIntStats;
 try{owned=await handle.stat({bigint:true});if(!owned.isFile()||owned.nlink!==1n)throw Error('Небезопасный временный файл модели.');await checkedDir(parent,parentId);await checkedDir(base,baseId);await checkedFile(filename,owned);}catch{await handle.close().catch(()=>undefined);throw new AssistantCleanupFailure();}
 const check=async()=>{await checkedDir(parent,parentId);await checkedDir(base,baseId);const current=await handle.stat({bigint:true});if(!sameId(current,owned)||!current.isFile()||current.nlink!==1n)throw Error('Временный файл модели изменился.');await checkedFile(filename,current);};
 let disposed=false,invalidated=false,sealed:VerifiedTemp|null=null;
 return {path:filename,handle,check,seal(verified){sealed={size:verified.size,stamp:verified.stamp,chunks:verified.chunks.map(digest=>Buffer.from(digest))};},invalidate(){invalidated=true;},async dispose(){
  if(disposed)return false;disposed=true;let snapshot:BigIntStats|null=null;
  try{
   if(!invalidated){
    await handle.sync();await check();const before=await handle.stat({bigint:true});
    if(sealed){
     if(!sameFile(before,sealed.stamp))throw Error('Файл модели изменился.');
     await authenticateSealed(handle,sealed);
    }
    await check();const after=await handle.stat({bigint:true});
    if(sameFile(before,after)&&!invalidated)snapshot=after;
   }
  }catch{invalidated=true;/* unsafe; leave exact path untouched */}
  try{await handle.close();}catch{return false;}
  if(!snapshot||invalidated)return false;
  try{
   await checkedDir(parent,parentId);return await removeCapturedAssistantFile(base,baseId,filename,snapshot,ops);
  }catch{return false;}
 }};
}
/** Digest the same opened ordinary handle that will be served to inference. */
export async function verifyAssistantTemp(owned:AssistantTemp,size:number,digest:string,signal:AbortSignal):Promise<VerifiedTemp>{
 if(!Number.isSafeInteger(size)||size<8||size>700*1024*1024||!/^([a-f0-9]{64}|[a-f0-9]{128})$/i.test(digest))throw Error('Некорректная модель.');
 await owned.check();const st=await owned.handle.stat({bigint:true});if(st.size!==BigInt(size))throw Error('Размер модели не совпадает.');
 const hash=createHash(digest.length===64?'sha256':'sha512'),chunk=Buffer.allocUnsafe(Math.min(1024*1024,size)),chunks:Buffer[]=[];let offset=0;
 while(offset<size){if(signal.aborted)throw Error('ИИ остановлен.');const n=Math.min(chunk.length,size-offset);let read=0;while(read<n){const {bytesRead}=await owned.handle.read(chunk,read,n-read,offset+read);if(!bytesRead)throw Error('Файл модели изменился.');read+=bytesRead;}if(offset===0&&chunk.subarray(0,4).toString('ascii')!=='GGUF')throw Error('Некорректная модель.');const bytes=chunk.subarray(0,n);hash.update(bytes);chunks.push(createHash('sha256').update(bytes).digest());offset+=n;}
 if(!timingSafeEqual(hash.digest(),Buffer.from(digest,'hex')))throw Error('Контрольная сумма модели не совпадает.');await owned.check();const after=await owned.handle.stat({bigint:true});if(!sameFile(st,after))throw Error('Файл модели изменился.');const verified={size,stamp:after,chunks};owned.seal(verified);return verified;
}
/** Authenticate each bounded chunk again before it reaches the model; a same-user
 * in-place change after verification cannot substitute unverified bytes. */
export async function openVerifiedAssistantTemp(owned:AssistantTemp,verified:VerifiedTemp,signal:AbortSignal):Promise<Readable>{
 try{await owned.check();if(!sameFile(verified.stamp,await owned.handle.stat({bigint:true})))throw Error('Файл модели изменился.');}
 catch(error){owned.invalidate();throw error;}
 async function* chunks(){
  try{
   let offset=0;for(const digest of verified.chunks){const buffer=await readAuthenticatedChunk(owned.handle,verified.size,offset,digest,signal);offset+=buffer.length;yield buffer;}
   if(offset!==verified.size)throw Error('Файл модели изменился.');
  }catch(error){owned.invalidate();throw error;}
 }
 return Readable.from(chunks(),{objectMode:false,highWaterMark:1024*1024});
}
