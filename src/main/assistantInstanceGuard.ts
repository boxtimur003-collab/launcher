import fs,{type BigIntStats} from 'node:fs';
import path from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
import type {RamTarget} from './assistantRamJournal';
import {sameRamTarget} from './assistantRamJournal';
import {LOADERS,type Loader} from '../shared/types';

const MAX_META_BYTES=512*1024;
const META='timor-instance.json';
const fail=()=>new Error('Не подтверждена обычная локальная папка или метаданные сборки. Ничего не перезаписано.');
const samePath=(a:string,b:string)=>process.platform==='win32'?path.normalize(a).toLowerCase()===path.normalize(b).toLowerCase():path.normalize(a)===path.normalize(b);
const sameDir=(a:BigIntStats,b:BigIntStats)=>a.dev===b.dev&&a.ino===b.ino&&a.birthtimeNs===b.birthtimeNs;
const ordinaryDir=(s:BigIntStats)=>s.isDirectory()&&!s.isSymbolicLink()&&s.ino>0n&&s.birthtimeNs>0n;
const ordinaryFile=(s:BigIntStats)=>s.isFile()&&!s.isSymbolicLink()&&s.nlink===1n&&s.ino>0n&&s.size>=1n&&s.size<=BigInt(MAX_META_BYTES);
const sameFile=(a:BigIntStats,b:BigIntStats)=>ordinaryFile(a)&&ordinaryFile(b)&&sameDir(a,b)&&a.size===b.size&&a.mtimeNs===b.mtimeNs&&a.ctimeNs===b.ctimeNs;
type Snapshot=RamTarget&{name:string;jvmArgs?:string;identity:string;loader:Loader};
const safeInt=(n:unknown,min:number,max:number):n is number=>Number.isSafeInteger(n)&&Number(n)>=min&&Number(n)<=max;
const safeString=(v:unknown,max:number):v is string=>typeof v==='string'&&v.length>0&&v.length<=max;
class BoundRamTarget {
 readonly root:string;readonly dir:string;readonly file:string;readonly identity:string;
 private readonly rootStat:BigIntStats;private readonly dirStat:BigIntStats;
 constructor(rootInput:string,readonly id:string){
  if(typeof rootInput!=='string'||!path.isAbsolute(rootInput)||typeof id!=='string'||id.length<1||id.length>120||id!==path.basename(id)||id==='.'||id==='..'||/[<>:"/\\|?*]/.test(id)||/[. ]$/.test(id)||[...id].some(ch=>ch.charCodeAt(0)<32)||/^(con|prn|aux|nul|com[0-9]|lpt[0-9])(?:\.|$)/i.test(id))throw fail();
  // Only a local drive path on Windows; no UNC/device paths or alternate streams.
  if(process.platform==='win32'&&(!/^[A-Za-z]:[\\/]/.test(rootInput)||rootInput.slice(2).includes(':')))throw fail();
  this.root=path.resolve(rootInput);this.dir=path.join(this.root,id);this.file=path.join(this.dir,META);
  this.rootStat=fs.lstatSync(this.root,{bigint:true});this.dirStat=fs.lstatSync(this.dir,{bigint:true});
  if(!ordinaryDir(this.rootStat)||!ordinaryDir(this.dirStat))throw fail();this.check();
  this.identity=createHash('sha256').update(JSON.stringify([process.platform==='win32'?this.root.toLowerCase():this.root,String(this.rootStat.dev),String(this.rootStat.ino),String(this.rootStat.birthtimeNs),process.platform==='win32'?this.dir.toLowerCase():this.dir,String(this.dirStat.dev),String(this.dirStat.ino),String(this.dirStat.birthtimeNs)])).digest('hex');
 }
 check():void{
  const root=fs.lstatSync(this.root,{bigint:true}),dir=fs.lstatSync(this.dir,{bigint:true});
  if(!ordinaryDir(root)||!ordinaryDir(dir)||!sameDir(root,this.rootStat)||!sameDir(dir,this.dirStat)||!samePath(fs.realpathSync(this.root),this.root)||!samePath(fs.realpathSync(this.dir),this.dir))throw fail();
 }
 stamp(file:string):BigIntStats{
  this.check();const s=fs.lstatSync(file,{bigint:true});if(!ordinaryFile(s)||!samePath(fs.realpathSync(file),file))throw fail();return s;
 }
 capture():{raw:Record<string,unknown>;snapshot:Snapshot;stamp:BigIntStats}{
  const stamp=this.stamp(this.file),fd=fs.openSync(this.file,fs.constants.O_RDONLY|(fs.constants.O_NOFOLLOW??0));
  let raw:Record<string,unknown>;
  try{
   if(!sameFile(stamp,fs.fstatSync(fd,{bigint:true})))throw fail();
   const bytes=Buffer.alloc(Number(stamp.size));let done=0;
   while(done<bytes.length){const n=fs.readSync(fd,bytes,done,bytes.length-done,done);if(n<=0)throw fail();done+=n;}
   if(!sameFile(stamp,fs.fstatSync(fd,{bigint:true}))||!sameFile(stamp,this.stamp(this.file)))throw fail();
   const parsed:unknown=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));if(!parsed||typeof parsed!=='object'||Array.isArray(parsed))throw fail();raw=parsed as Record<string,unknown>;
  }finally{fs.closeSync(fd);}
  if(raw.id!==this.id||!safeInt(raw.createdAt,0,Number.MAX_SAFE_INTEGER)||!safeString(raw.name,200)||!safeString(raw.mcVersion,120)||!LOADERS.includes(raw.loader as Loader)||
   !(raw.loaderVersion===null||safeString(raw.loaderVersion,120))||!(raw.ramMb===null||safeInt(raw.ramMb,256,262144))||
   !(raw.jvmArgs===undefined||typeof raw.jvmArgs==='string'&&raw.jvmArgs.length<=4096))throw fail();
  const snapshot:Snapshot={id:this.id,createdAt:raw.createdAt,name:raw.name,mcVersion:raw.mcVersion,loader:raw.loader as Loader,loaderVersion:raw.loaderVersion,ramMb:raw.ramMb,jvmArgs:raw.jvmArgs,identity:this.identity};
  return {raw,snapshot,stamp};
 }
 replace(expected:Snapshot,next:number|null):void{
  if(next!==null&&!safeInt(next,256,262144))throw fail();
  const {raw,snapshot,stamp}=this.capture();
  if(expected.identity!==this.identity||!sameRamTarget(snapshot,expected)||snapshot.ramMb!==expected.ramMb||snapshot.jvmArgs!==expected.jvmArgs)throw fail();
  raw.ramMb=next;const bytes=Buffer.from(JSON.stringify(raw,null,2));if(bytes.length>MAX_META_BYTES)throw fail();
  const tmp=path.join(this.dir,'timor-assistant-ram-'+randomUUID()+'.tmp');
  this.check();const fd=fs.openSync(tmp,'wx+',0o600);let written:BigIntStats;
  try{
   const empty=fs.fstatSync(fd,{bigint:true}),named=fs.lstatSync(tmp,{bigint:true});
   if(!empty.isFile()||empty.isSymbolicLink()||empty.nlink!==1n||!sameDir(empty,named)||empty.size!==0n)throw fail();
   fs.writeFileSync(fd,bytes);fs.fsyncSync(fd);written=fs.fstatSync(fd,{bigint:true});
   if(!ordinaryFile(written)||written.size!==BigInt(bytes.length))throw fail();
  }finally{fs.closeSync(fd);}
  // Exclusive captured temp and source CAS; never unlink/clean uncertain paths.
  if(!sameFile(written,this.stamp(tmp))||!sameFile(stamp,this.stamp(this.file)))throw fail();
  this.check();fs.renameSync(tmp,this.file);const final=this.stamp(this.file);
  if(!sameDir(written,final)||written.size!==final.size)throw fail();
 }
}
export function readAssistantInstance(root:string,id:string):Snapshot{return new BoundRamTarget(root,id).capture().snapshot;}
export function assistantDirectoryIdentity(root:string,id:string):string|null{try{return new BoundRamTarget(root,id).capture().snapshot.identity;}catch{return null;}}
export function writeAssistantRam(root:string,id:string,expected:Snapshot,next:number|null):void{new BoundRamTarget(root,id).replace(expected,next);}
const mutations=new Map<string,symbol>();
let ordinaryWork=0;
export function ordinaryAssistantWorkBusy():boolean{return ordinaryWork>0;}
export async function withOrdinaryAssistantGuard<T>(fn:()=>T|Promise<T>):Promise<T>{
 if(assistantMutationBusy())throw fail();ordinaryWork++;try{return await fn();}finally{ordinaryWork--;}
}
export function assistantMutationBusy():boolean{return mutations.size>0;}
export function isAssistantMutating(id:string,owner?:symbol):boolean{const active=mutations.get(id);return active!==undefined&&active!==owner;}
/** Synchronous main-thread lease; only an opaque owner may revalidate/rollback its transaction. */
export function beginAssistantMutation(id:string):{owner:symbol;release:()=>void}{
 if(assistantMutationBusy()||ordinaryAssistantWorkBusy())throw fail();const owner=Symbol('assistant-ram');mutations.set(id,owner);
 return {owner,release:()=>{if(mutations.get(id)===owner)mutations.delete(id);}};
}
