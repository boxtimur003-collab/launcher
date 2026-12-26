import fs,{type BigIntStats} from 'node:fs';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
export interface RamTarget {id:string;createdAt:number;mcVersion:string;loader:string;loaderVersion:string|null;ramMb:number|null;directoryIdentity?:string;rootEpoch?:string}
export interface RamJournal {version:1;status:'prepared'|'committed';target:Omit<RamTarget,'ramMb'>;before:number|null;after:number}
const mb=(v:unknown):v is number=>Number.isSafeInteger(v)&&Number(v)>=256&&Number(v)<=262144;
const limited=(v:unknown,max:number):v is string=>typeof v==='string'&&v.length<=max;
const binding=(v:unknown):v is string=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const epoch=(v:unknown):v is string=>typeof v==='string'&&/^[a-f0-9-]{36}$/i.test(v);
/** Legacy journals are readable but never authorize recovery/mutation. */
export function sameRamDirectory(target:RamJournal['target'],identity:string|null,rootEpoch:string):boolean{return binding(target.directoryIdentity)&&epoch(target.rootEpoch)&&target.directoryIdentity===identity&&target.rootEpoch===rootEpoch;}
export const MAX_JOURNAL_BYTES=16*1024;
export function parseRamJournal(value:unknown):RamJournal|null{
 if(!value||typeof value!=='object')return null;
 const v=value as RamJournal;
 if(v.version!==1||!['prepared','committed'].includes(v.status)||!v.target||!limited(v.target.id,120)||
 !Number.isSafeInteger(v.target.createdAt)||!limited(v.target.mcVersion,120)||!limited(v.target.loader,40)||!(v.target.loaderVersion===null||limited(v.target.loaderVersion,120))||
 !((v.target.directoryIdentity===undefined&&v.target.rootEpoch===undefined)||(binding(v.target.directoryIdentity)&&epoch(v.target.rootEpoch)))||
 !(v.before===null||mb(v.before))||!mb(v.after)||v.before===v.after)return null;
 return {version:1,status:v.status,target:{id:v.target.id,createdAt:v.target.createdAt,mcVersion:v.target.mcVersion,loader:v.target.loader,loaderVersion:v.target.loaderVersion,...(binding(v.target.directoryIdentity)&&epoch(v.target.rootEpoch)?{directoryIdentity:v.target.directoryIdentity,rootEpoch:v.target.rootEpoch}:{})},before:v.before,after:v.after};
}
export function sameRamTarget(a:RamTarget,b:RamJournal['target']):boolean{
 return a.id===b.id&&a.createdAt===b.createdAt&&a.mcVersion===b.mcVersion&&a.loader===b.loader&&a.loaderVersion===b.loaderVersion;
}
export function priorRamJournalMatches(current:RamTarget|null,journal:RamJournal,identity:string|null,rootEpoch:string):boolean{
 return journal.status==='committed'&&current!==null&&sameRamTarget(current,journal.target)&&sameRamDirectory(journal.target,identity,rootEpoch)&&current.ramMb===journal.after;
}
export function restoreRam(current:RamTarget,journal:RamJournal):'restore'|'unchanged'|'conflict'{
 if(!sameRamTarget(current,journal.target))return 'conflict';
 if(current.ramMb===journal.before)return 'unchanged';
 if(current.ramMb===journal.after)return 'restore';
 return 'conflict';
}
const error=()=>new Error('Журнал восстановления повреждён или недоступен; его файл не удалён.');
const samePath=(a:string,b:string)=>process.platform==='win32'?a.toLowerCase()===b.toLowerCase():a===b;
const sameId=(a:BigIntStats,b:BigIntStats)=>a.dev===b.dev&&a.ino===b.ino;
const sameFile=(a:BigIntStats,b:BigIntStats)=>sameId(a,b)&&a.size===b.size&&a.mtimeNs===b.mtimeNs&&a.ctimeNs===b.ctimeNs&&a.nlink===1n&&b.nlink===1n;
const ordinary=(s:BigIntStats)=>s.isFile()&&!s.isSymbolicLink()&&s.nlink===1n&&s.size>=0n&&s.size<=BigInt(MAX_JOURNAL_BYTES);
class ConfinedJournal{
 readonly root:string;readonly file:string;private readonly parent:BigIntStats;
 constructor(file:string){this.root=fs.realpathSync(path.dirname(path.resolve(file)));this.parent=fs.lstatSync(this.root,{bigint:true});this.file=path.join(this.root,path.basename(file));this.checkRoot();}
 checkRoot():void{const s=fs.lstatSync(this.root,{bigint:true});if(!s.isDirectory()||s.isSymbolicLink()||!samePath(fs.realpathSync(this.root),this.root)||!sameId(s,this.parent))throw error();}
 stat(file:string):BigIntStats|null{this.checkRoot();let s:BigIntStats;try{s=fs.lstatSync(file,{bigint:true});}catch(e){if((e as NodeJS.ErrnoException).code==='ENOENT')return null;throw e;}if(!ordinary(s)||!samePath(fs.realpathSync(file),file))throw error();return s;}
 read():{value:RamJournal|null;stamp:BigIntStats|null}{
  const stamp=this.stat(this.file);if(!stamp)return {value:null,stamp:null};const fd=fs.openSync(this.file,'r');try{
   const opened=fs.fstatSync(fd,{bigint:true});if(!ordinary(opened)||!sameFile(stamp,opened))throw error();
   const bytes=Buffer.alloc(Number(stamp.size));let done=0;while(done<bytes.length){const n=fs.readSync(fd,bytes,done,bytes.length-done,done);if(!n)throw error();done+=n;}
   const after=this.stat(this.file);if(!after||!sameFile(stamp,after)||!sameFile(stamp,fs.fstatSync(fd,{bigint:true})))throw error();
   const raw:unknown=JSON.parse(bytes.toString('utf8'));if(raw&&typeof raw==='object'&&(raw as {version?:unknown;status?:unknown}).version===1&&(raw as {status?:unknown}).status==='cleared'&&Object.keys(raw).length===2)return {value:null,stamp};
   const value=parseRamJournal(raw);if(!value)throw error();return {value,stamp};
  }finally{fs.closeSync(fd);}
 }
 replace(raw:string,stamp:BigIntStats|null):void{
  if(Buffer.byteLength(raw)>MAX_JOURNAL_BYTES)throw error();this.checkRoot();const tmp=path.join(this.root,'assistant-ram-journal-'+randomUUID()+'.tmp');
  // Exclusive random sibling avoids pre-created .tmp links. Flush the exact writable
  // handle before rename; no delete/unlink fallback if any identity became uncertain.
  const fd=fs.openSync(tmp,'wx+',0o600);let written:BigIntStats;
  try{const initial=fs.fstatSync(fd,{bigint:true}),named=this.stat(tmp);if(!named||!ordinary(initial)||!sameFile(initial,named))throw error();fs.writeFileSync(fd,raw,{encoding:'utf8'});fs.fsyncSync(fd);written=fs.fstatSync(fd,{bigint:true});if(!ordinary(written))throw error();}finally{fs.closeSync(fd);}
  const newStamp=this.stat(tmp),current=this.stat(this.file);if(!newStamp||!sameFile(written,newStamp)||(stamp?(!current||!sameFile(stamp,current)):current!==null))throw error();
  fs.renameSync(tmp,this.file);const final=this.stat(this.file);if(!final||!sameId(written,final)||written.size!==final.size)throw error();
 }
}
export class RamJournalStore{
 private confined:ConfinedJournal|null=null;
 constructor(private readonly file:string){}
 private journal():ConfinedJournal{return this.confined??=new ConfinedJournal(this.file);}
 get():RamJournal|null{return this.journal().read().value;}
 put(j:RamJournal):void{const parsed=parseRamJournal(j);if(!parsed)throw error();const journal=this.journal();journal.replace(JSON.stringify(parsed),journal.read().stamp);}
 /** CAS on exact parsed journal content plus the confined file stamp at publication. */
 putExpected(next:RamJournal,expected:RamJournal|null):void{
  const parsed=parseRamJournal(next);if(!parsed)throw error();const journal=this.journal(),{value,stamp}=journal.read();
  if(JSON.stringify(value)!==JSON.stringify(expected))throw error();
  journal.replace(JSON.stringify(parsed),stamp);
 }
 clearExpected(expected:RamJournal):void{
  const journal=this.journal(),{value,stamp}=journal.read();
  if(JSON.stringify(value)!==JSON.stringify(expected))throw error();
  journal.replace('{"version":1,"status":"cleared"}',stamp);
 }
 // Clear with a tiny atomic tombstone, not unlink; malformed/hardlinked/junction
 // journals fail closed, leaving the previous record available for safe review.
 clear():void{const journal=this.journal(),{value,stamp}=journal.read();if(value)journal.replace('{"version":1,"status":"cleared"}',stamp);}
}
