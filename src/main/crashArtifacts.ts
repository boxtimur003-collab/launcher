import fs from 'node:fs';
import path from 'node:path';
import type { CrashLine, CrashSource } from '../shared/crashDiagnosis';
interface Artifact{file:string;source:Exclude<CrashSource,'console'>;size:number;mtime:number;ino:number;dev:number}
export type CrashSnapshot=Map<string,Artifact>;
const LIMIT=128*1024;
function candidates(dir:string):Artifact[]{
 const files:{file:string;source:Artifact['source']}[]=[{file:path.join(dir,'logs','latest.log'),source:'minecraft-log'}];
 try{for(const e of fs.readdirSync(path.join(dir,'crash-reports'),{withFileTypes:true}))if(e.isFile()&&/^crash-[^/\\]+\.txt$/i.test(e.name))files.push({file:path.join(dir,'crash-reports',e.name),source:'crash-report'});}catch{/* no report */}
 try{for(const e of fs.readdirSync(dir,{withFileTypes:true}))if(e.isFile()&&/^hs_err_pid\d+\.log$/i.test(e.name))files.push({file:path.join(dir,e.name),source:'jvm-report'});}catch{/* no report */}
 return files.flatMap(({file,source})=>{try{
  if(fs.lstatSync(path.dirname(file)).isSymbolicLink())return[];
  const stat=fs.lstatSync(file);if(!stat.isFile()||stat.isSymbolicLink())return[];
  return [{file,source,size:stat.size,mtime:stat.mtimeMs,ino:stat.ino,dev:stat.dev}];
 }catch{return[];}});
}
export function snapshotCrashArtifacts(dir:string):CrashSnapshot{return new Map(candidates(dir).map(x=>[x.file,x]))}
function readBounded(a:Artifact,start=0):string[]{
 let fd:number|undefined;try{
 fd=fs.openSync(a.file,'r');const size=fs.fstatSync(fd).size;const available=Math.max(0,size-start);
 const head=Buffer.alloc(available>LIMIT?LIMIT/2:available),n=fs.readSync(fd,head,0,head.length,start);
 const sections=[head.subarray(0,n).toString('utf8')];
 if(available>LIMIT){const tail=Buffer.alloc(LIMIT/2),k=fs.readSync(fd,tail,0,tail.length,size-tail.length);sections.push(tail.subarray(0,k).toString('utf8'));}
 return sections.join('\n').split(/\r?\n/).filter(Boolean).map(x=>x.slice(0,2500));
 }catch{return [];}finally{if(fd!==undefined)try{fs.closeSync(fd);}catch{/* best effort */}}
}
export function freshCrashLines(dir:string,before:CrashSnapshot,startedAt:number):CrashLine[]{
 const fresh=candidates(dir).filter(a=>{const old=before.get(a.file);return a.mtime>=startedAt-1000&&(!old||a.mtime!==old.mtime||a.size!==old.size||a.ino!==old.ino||a.dev!==old.dev);}).sort((a,b)=>b.mtime-a.mtime);
 const chosen=fresh.filter(a=>a.source!=='minecraft-log').slice(0,3);const latest=fresh.find(a=>a.source==='minecraft-log');if(latest)chosen.push(latest);
 const lines:CrashLine[]=[];
 for(const a of chosen.reverse()){const old=before.get(a.file);const start=a.source==='minecraft-log'&&old&&old.ino===a.ino&&old.dev===a.dev&&a.size>old.size?old.size:0;const text=readBounded(a,start);for(const line of text.length>700?[...text.slice(0,350),...text.slice(-350)]:text)lines.push({source:a.source,text:line});}
 return lines;
}
