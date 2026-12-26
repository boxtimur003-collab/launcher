/** Manual model inference never writes, copies, downloads or removes weights.
 * The only readable file is the selected ordinary canonical file, captured as
 * one read-only descriptor. Full digest first, independent chunk digests again
 * before delivery. No raw path is exposed to the renderer. */
import fsp,{type FileHandle} from 'node:fs/promises';
import {constants,type BigIntStats} from 'node:fs';
import path from 'node:path';
import {createHash,timingSafeEqual} from 'node:crypto';
import {Readable} from 'node:stream';
import {MODEL_CAP} from '../shared/assistantModelCatalog';
import {AssistantCleanupFailure} from './assistantInferenceDrain';
import {awaitAssistantCleanupStep} from './assistantOwnedOperation';
const CHUNK=1024*1024;
const windows=process.platform==='win32';
const samePath=(a:string,b:string)=>windows?a.toLowerCase()===b.toLowerCase():a===b;
const sameId=(a:BigIntStats,b:BigIntStats)=>a.dev===b.dev&&a.ino===b.ino;
const sameFile=(a:BigIntStats,b:BigIntStats)=>a.isFile()&&b.isFile()&&!a.isSymbolicLink()&&!b.isSymbolicLink()&&a.nlink===1n&&b.nlink===1n&&sameId(a,b)&&a.size===b.size&&a.birthtimeNs===b.birthtimeNs&&a.mtimeNs===b.mtimeNs&&a.ctimeNs===b.ctimeNs;
const changed=()=>new Error('Файл модели изменился или находится в небезопасной папке.');
const stop=(signal:AbortSignal)=>{if(signal.aborted)throw Error('ИИ остановлен.');};
interface Parent {path:string;id:BigIntStats}
async function parents(file:string):Promise<Parent[]>{
 const root=path.parse(file).root,parts=path.dirname(file).slice(root.length).split(path.sep).filter(Boolean);
 if(parts.length>32)throw changed();
 const dirs:Parent[]=[];let current=root;
 for(const part of ['',...parts]){
  if(part)current=path.join(current,part);
  const st=await fsp.lstat(current,{bigint:true});
  if(!st.isDirectory()||st.isSymbolicLink()||!samePath(await fsp.realpath(current),current)||st.ino===0n)throw changed();
  dirs.push({path:current,id:st});
 }
 return dirs;
}
async function checkParents(dirs:readonly Parent[]):Promise<void>{
 for(const d of dirs){const st=await fsp.lstat(d.path,{bigint:true});if(!st.isDirectory()||st.isSymbolicLink()||!sameId(st,d.id)||!samePath(await fsp.realpath(d.path),d.path))throw changed();}
}
/** Windows has no reliable Node GetDriveType primitive. Restrict this first
 * manual route to the canonical drive/volume containing Windows itself;
 * UNC, mapped/alias paths, other volumes and reparse descendants are refused.
 * Other platforms are used only by isolated source tests; UI is Windows-only. */
async function localVolume(file:string,stamp:BigIntStats):Promise<void>{
 if(!windows)return;
 const system=process.env.SystemRoot;
 if(!system||!validPath(system)||!samePath(path.parse(system).root,path.parse(file).root))throw Error('Для ручной модели пока поддерживается обычная папка на системном диске Windows.');
 const dir=await fsp.lstat(system,{bigint:true});
 if(!dir.isDirectory()||dir.isSymbolicLink()||!samePath(await fsp.realpath(system),system)||dir.dev===0n||dir.dev!==stamp.dev)throw changed();
}
function validPath(file:string):boolean{
 if(typeof file!=='string'||file.length<4||file.length>4096||!path.isAbsolute(file)||!samePath(path.resolve(file),file)||file.includes('\0'))return false;
 if(!windows)return true;
 return /^[A-Za-z]:\\/.test(file)&&!/[:<>"/|?*\x00-\x1f]/.test(file.slice(2))&&file.slice(3).split('\\').every(x=>x.length>0&&!x.endsWith('.')&&!x.endsWith(' ')); // eslint-disable-line no-control-regex
}
async function closeOwned(handle:FileHandle):Promise<void>{
 try{await awaitAssistantCleanupStep(()=>handle.close());if(handle.fd!==-1)throw Error('Descriptor remains open');}
 catch{throw new AssistantCleanupFailure();}
}
export interface ReadOnlyAssistantModel{
 assertCurrent():Promise<void>;
 assertFullyServed():Promise<void>;
 openStream(signal:AbortSignal):Promise<Readable>;
 close():Promise<void>;
}
/** Exact pinned digest is supplied by the host; runner separately checks
 * canonical Q3 metadata, while unit fixtures may use synthetic bytes. */
export async function openReadOnlyAssistantModel(file:string,size:number,digest:string,signal:AbortSignal):Promise<ReadOnlyAssistantModel>{
 if(!validPath(file)||!file.toLowerCase().endsWith('.gguf')||!Number.isSafeInteger(size)||size<8||size>MODEL_CAP||!/^[a-f0-9]{64}$/.test(digest))throw Error('Некорректные данные модели.');
 stop(signal);
 let handle:FileHandle|undefined;
 try{
  const dirs=await parents(file),before=await fsp.lstat(file,{bigint:true});
  if(!before.isFile()||before.isSymbolicLink()||before.nlink!==1n||before.ino===0n||before.dev===0n||before.size!==BigInt(size)||!samePath(await fsp.realpath(file),file))throw changed();
  await localVolume(file,before);await checkParents(dirs);stop(signal);
  // Never open with write flags; on Linux tests NOFOLLOW/NONBLOCK also refuse
  // a substituted symlink/FIFO. Windows identity is rechecked after open.
  const owned=handle=await fsp.open(file,constants.O_RDONLY|(constants.O_NOFOLLOW??0)|(constants.O_NONBLOCK??0));
  const captured=await owned.stat({bigint:true});
  let closed=false,served=false,complete=false,closing:Promise<void>|null=null;
  const assertCurrent=async()=>{if(closed||!sameFile(before,captured)||!sameFile(captured,await owned.stat({bigint:true})))throw changed();await checkParents(dirs);if(!sameFile(captured,await fsp.lstat(file,{bigint:true}))||!samePath(await fsp.realpath(file),file))throw changed();};
  await assertCurrent();stop(signal);
  const whole=createHash('sha256'),chunks:Buffer[]=[];
  async function readChunk(offset:number,s:AbortSignal):Promise<Buffer>{
   const n=Math.min(CHUNK,size-offset),buffer=Buffer.allocUnsafe(n);let read=0;
   while(read<n){stop(s);const {bytesRead}=await owned.read(buffer,read,n-read,offset+read);if(!bytesRead)throw changed();read+=bytesRead;}
   stop(s);return buffer;
  }
  for(let offset=0;offset<size;offset+=CHUNK){const chunk=await readChunk(offset,signal);if(offset===0&&chunk.subarray(0,4).toString('ascii')!=='GGUF')throw Error('Файл не является GGUF.');whole.update(chunk);chunks.push(createHash('sha256').update(chunk).digest());}
  if(!timingSafeEqual(whole.digest(),Buffer.from(digest,'hex')))throw Error('Контрольная сумма модели не совпадает.');
  await assertCurrent();stop(signal);
  return {assertCurrent,async assertFullyServed(){if(!complete)throw changed();await assertCurrent();},async openStream(s){
   if(served||closed)throw changed();served=true;await assertCurrent();stop(s);
   async function* verifiedChunks(){
    let offset=0;
    for(const expected of chunks){const chunk=await readChunk(offset,s);if(!timingSafeEqual(createHash('sha256').update(chunk).digest(),expected))throw changed();stop(s);offset+=chunk.length;yield chunk;}
    if(offset!==size)throw changed();await assertCurrent();stop(s);complete=true;
   }
   return Readable.from(verifiedChunks(),{objectMode:false,highWaterMark:CHUNK});
  },async close(){if(!closing){closed=true;closing=closeOwned(owned);}await closing;}};
 }catch(error){if(handle)await closeOwned(handle);throw error;}
}
