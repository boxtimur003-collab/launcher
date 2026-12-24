import fs from 'node:fs';
import { writeFileAtomic } from './atomic';
export interface RamTarget {id:string;createdAt:number;mcVersion:string;loader:string;loaderVersion:string|null;ramMb:number|null}
export interface RamJournal {version:1;status:'prepared'|'committed';target:Omit<RamTarget,'ramMb'>;before:number|null;after:number}
const mb=(v:unknown):v is number=>Number.isSafeInteger(v)&&Number(v)>=256&&Number(v)<=262144;
export function parseRamJournal(value:unknown):RamJournal|null{
 if(!value||typeof value!=='object')return null;
 const v=value as RamJournal;
 if(v.version!==1||!['prepared','committed'].includes(v.status)||!v.target||typeof v.target.id!=='string'||v.target.id.length>120||
 !Number.isSafeInteger(v.target.createdAt)||typeof v.target.mcVersion!=='string'||typeof v.target.loader!=='string'||!(v.target.loaderVersion===null||typeof v.target.loaderVersion==='string')||
 !(v.before===null||mb(v.before))||!mb(v.after)||v.before===v.after)return null;
 return v;
}
export function sameRamTarget(a:RamTarget,b:RamJournal['target']):boolean{
 return a.id===b.id&&a.createdAt===b.createdAt&&a.mcVersion===b.mcVersion&&a.loader===b.loader&&a.loaderVersion===b.loaderVersion;
}
export function restoreRam(current:RamTarget,journal:RamJournal):'restore'|'unchanged'|'conflict'{
 if(!sameRamTarget(current,journal.target))return 'conflict';
 if(current.ramMb===journal.before)return 'unchanged';
 if(current.ramMb===journal.after)return 'restore';
 return 'conflict';
}
export class RamJournalStore{
 constructor(private readonly file:string){}
 get():RamJournal|null{
  if(!fs.existsSync(this.file))return null;
  const parsed=parseRamJournal(JSON.parse(fs.readFileSync(this.file,'utf8')));
  if(!parsed)throw new Error('Журнал восстановления повреждён; ничего не изменено.');
  return parsed;
 }
 // Windows FlushFileBuffers requires a writable handle. r+ retains the atomic
 // journal bytes without truncating, and keeps mandatory durable flush on all platforms.
 put(j:RamJournal):void{writeFileAtomic(this.file,JSON.stringify(j));const fd=fs.openSync(this.file,'r+');try{fs.fsyncSync(fd)}finally{fs.closeSync(fd)}}
 clear():void{fs.rmSync(this.file,{force:true})}
}
