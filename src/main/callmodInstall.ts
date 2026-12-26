/** Install only bundled Timor call-mod files. Complete, stage and verify the whole
 * replacement before touching an existing working mod; on uncertainty preserve copies. */
import fs from 'node:fs/promises';
import {constants,type BigIntStats} from 'node:fs';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
const managed=/^timor-(call|fabric-api)-.*\.jar$/;
const samePath=(a:string,b:string)=>process.platform==='win32'?a.toLowerCase()===b.toLowerCase():a===b;
const same=(a:BigIntStats,b:BigIntStats)=>a.isFile()&&b.isFile()&&a.dev===b.dev&&a.ino===b.ino&&a.size===b.size&&a.mtimeNs===b.mtimeNs;
async function stat(p:string):Promise<BigIntStats|null>{return fs.lstat(p,{bigint:true}).catch((e:NodeJS.ErrnoException)=>{if(e.code==='ENOENT')return null;throw e;});}
const readable=(s:BigIntStats|null):s is BigIntStats=>!!s&&s.isFile()&&!s.isSymbolicLink()&&s.size>0n;
const regular=(s:BigIntStats|null):s is BigIntStats=>readable(s)&&s.nlink===1n;
interface Captured {name:string;file:string;stamp:BigIntStats}
export async function installCallModFiles(from:string,gameDir:string,loader:string,mc:string):Promise<boolean>{
 if(!['forge','fabric','quilt'].includes(loader)||!/^[A-Za-z0-9][A-Za-z0-9._-]{0,59}$/.test(mc))return false;
 const forge=loader==='forge',jar=`timor-call-${forge?'forge-':''}${mc}.jar`;
 const source=await stat(path.join(from,jar));
 if(!readable(source))return false; // no game-folder operation at all for missing bundle
 const game=await fs.realpath(gameDir),mods=path.join(game,'mods');
 let root=await stat(mods);
 const checkRoot=async()=>{
  const now=await stat(mods);
  if(!now||!now.isDirectory()||now.isSymbolicLink()||!samePath(await fs.realpath(mods),mods)||root&&(now.dev!==root.dev||now.ino!==root.ino))throw Error('Папка модов изменилась.');
 };
 const initial=root?(await checkRoot(),await fs.readdir(mods)):[];
 let hasApi=forge;
 if(!forge)for(const name of initial.filter(x=>/^fabric-api.*\.jar$/i.test(x))){
  const s=await stat(path.join(mods,name));
  if(!readable(s))throw Error('Проверьте обычный файл Fabric API.');
  hasApi=true;
 }
 const names=hasApi?[jar]:[jar,`timor-fabric-api-${mc}.jar`];
 const sources:Captured[]=[];
 for(const name of names){const file=path.join(from,name),stamp=await stat(file);if(!readable(stamp))return false;sources.push({name,file,stamp});}
 // The full required bundle is available; only now create the ordinary destination.
 if(!root){await fs.mkdir(mods);root=await stat(mods);}
 if(!root)throw Error('Папка модов исчезла.');
 await checkRoot();
 const token=randomUUID(),staged:Captured[]=[],old:Captured[]=[],backups:Captured[]=[],published:Captured[]=[];
 const erase=async(item:Captured)=>{
  await checkRoot();const now=await stat(item.file);if(now&&same(now,item.stamp))await fs.unlink(item.file);
 };
 let committed=false,probeFile:Captured|null=null;
 try{
  for(const name of (await fs.readdir(mods)).filter(x=>managed.test(x))){
   const file=path.join(mods,name),stamp=await stat(file);
   if(!regular(stamp))throw Error('Старый файл мода не является обычным файлом; он сохранён.');
   old.push({name,file,stamp});
  }
  for(const s of sources){
   await checkRoot();const file=path.join(mods,`.timor-call-stage-${token}-${s.name}.part`);
   await fs.copyFile(s.file,file,constants.COPYFILE_EXCL);
   const stamp=await stat(file);
   if(!regular(stamp)||stamp.size!==s.stamp.size)throw Error('Не удалось подготовить копию мода.');
   staged.push({name:s.name,file,stamp});
   const current=await stat(s.file);if(!readable(current)||!same(current,s.stamp))throw Error('Файл поставки мода изменился.');
  }
  // Test exclusive hard-link publication on this filesystem before moving old files.
  // If unsupported, fail without touching active mods.
  const probe=path.join(mods,`.timor-call-link-${token}.probe`);
  await fs.link(staged[0]!.file,probe);
  const proof=await stat(probe);if(!proof||!same(proof,staged[0]!.stamp))throw Error('Не удалось подтвердить атомарную установку мода.');
  probeFile={name:'probe',file:probe,stamp:proof};await erase(probeFile);probeFile=null;
  for(const previous of old){
   await checkRoot();const now=await stat(previous.file);if(!regular(now)||!same(now,previous.stamp))throw Error('Старый мод изменился.');
   const file=path.join(mods,`.timor-call-previous-${token}-${previous.name}.bak`);
   if(await stat(file))throw Error('Неожиданный файл резервной копии.');
   await fs.rename(previous.file,file);
   backups.push({name:previous.name,file,stamp:previous.stamp});
   const saved=await stat(file);if(!saved||!same(saved,previous.stamp))throw Error('Резервная копия изменилась.');
  }
  for(const item of staged){
   await checkRoot();const file=path.join(mods,item.name);
   const actual=await stat(item.file);if(!actual||!same(actual,item.stamp))throw Error('Подготовленный мод изменился.');
   // link() is exclusive: never overwrite a file that arrived after staging.
   await fs.link(item.file,file);
   published.push({name:item.name,file,stamp:item.stamp});
   const installed=await stat(file);if(!installed||!same(installed,item.stamp))throw Error('Установленный мод изменился.');
  }
  committed=true;return true;
 }finally{
  if(probeFile)await erase(probeFile).catch(()=>undefined);
  if(!committed){
   for(const item of published)await erase(item).catch(()=>undefined);
   for(const backup of backups){
    try{
     await checkRoot();const actual=await stat(backup.file);
     if(!actual||!same(actual,backup.stamp))continue;
     // A foreign/replaced target is not overwritten; keep the exact backup.
     await fs.link(backup.file,path.join(mods,backup.name));await erase(backup);
    }catch{/* preserve backup rather than deleting uncertain data */}
   }
  }else for(const backup of backups)await erase(backup).catch(()=>undefined);
  for(const item of staged)await erase(item).catch(()=>undefined);
 }
}
