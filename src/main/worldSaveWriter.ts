/** World-only publisher: exclusive directories/files, level.dat published last
 * by the caller, no recursive cleanup of unknown paths. This is not a native
 * Windows ACL/reparse race-proof sandbox; external concurrent filesystem
 * replacement is conservatively checked by identity at each boundary. */
import fs from 'node:fs';
import path from 'node:path';

type Identity=Readonly<{dev:bigint;ino:bigint;birthtimeNs:bigint}>;
const identity=(s:fs.BigIntStats):Identity=>Object.freeze({dev:s.dev,ino:s.ino,birthtimeNs:s.birthtimeNs});
const same=(a:Identity,b:fs.BigIntStats):boolean=>b.ino!==0n&&a.dev===b.dev&&a.ino===b.ino&&a.birthtimeNs===b.birthtimeNs&&!b.isSymbolicLink();
const compare=(p:string):string=>process.platform==='win32'?path.resolve(p).toLowerCase():path.resolve(p);
const folded=(p:string):string=>p.normalize('NFC').toLocaleLowerCase('en-US');
const missing=(error:unknown):boolean=>(error as NodeJS.ErrnoException)?.code==='ENOENT';
function ordinaryDir(dir:string):fs.BigIntStats{
 const st=fs.lstatSync(dir,{bigint:true});
 if(!st.isDirectory()||st.isSymbolicLink()||st.ino===0n||compare(fs.realpathSync.native(dir))!==compare(dir))
  throw Error('Папка инстанса или мира является ссылкой, изменилась либо недоступна.');
 return st;
}
function statIfPresent(name:string):fs.BigIntStats|null{
 try{return fs.lstatSync(name,{bigint:true});}catch(e){if(missing(e))return null;throw e;}
}
export interface WorldGameLease {readonly dir:string;assertCurrent():void;checkBeforePublish(bytes:number):void;}
/** No mkdir and no mutation during the review. */
export function captureWorldGame(gameDir:string):WorldGameLease{
 const dir=path.resolve(gameDir),id=identity(ordinaryDir(dir)),saves=path.join(dir,'saves');
 const current=()=>{if(!same(id,ordinaryDir(dir)))throw Error('Папка выбранной сборки изменилась. Выберите мир заново.');};
 return Object.freeze({dir,assertCurrent:current,checkBeforePublish(bytes:number){
  current();
  if(statIfPresent(saves)){try{ordinaryDir(saves);}catch{throw Error('Папка saves является ссылкой или недоступна.');}}
  if(!Number.isSafeInteger(bytes)||bytes<1)throw Error('Некорректный объём мира.');
  const disk=fs.statfsSync(dir,{bigint:true});
  if(disk.bavail*disk.bsize<BigInt(bytes)+64n*1024n*1024n)throw Error('Недостаточно места для безопасного импорта мира.');
 }});
}
type OwnedDir={name:string;id:Identity};
type OwnedFile={name:string;id:Identity;verified:Readonly<{size:bigint;mtimeNs:bigint;ctimeNs:bigint}>|null};
/** Tracks only objects actually created by this import. */
export class WorldSaveWriter{
 readonly dirName:string;
 private readonly saves:string;
 private readonly savesIdentity:Identity;
 private readonly destination:string;
 private readonly ownedDirs=new Map<string,OwnedDir>();
 private readonly ownedFiles:OwnedFile[]=[];
 private ownedSaves=false;
 private closed=false;
 constructor(private readonly game:WorldGameLease,folderBase:string){
  game.assertCurrent();
  if(folderBase!==path.basename(folderBase)||folderBase==='.'||folderBase==='..'||!folderBase)throw Error('Некорректное имя папки мира.');
  this.saves=path.join(game.dir,'saves');
  if(!statIfPresent(this.saves)){
   try{fs.mkdirSync(this.saves);this.ownedSaves=true;}catch(e){if((e as NodeJS.ErrnoException).code!=='EEXIST')throw e;}
  }
  try{this.savesIdentity=identity(ordinaryDir(this.saves));}catch{throw Error('Папка saves является ссылкой или недоступна.');}
  const known=new Set(fs.readdirSync(this.saves).map(folded));let reserved:string|null=null;
  try{
   for(let n=1;n<=10_000;n++){
    const name=n===1?folderBase:`${folderBase} (${n})`;
    if(known.has(folded(name)))continue;
    this.assertSaves();
    const candidate=path.join(this.saves,name);
    try{fs.mkdirSync(candidate);}catch(e){if((e as NodeJS.ErrnoException).code==='EEXIST')continue;throw e;}
    const st=ordinaryDir(candidate);
    this.ownedDirs.set(candidate,{name:candidate,id:identity(st)});reserved=candidate;break;
   }
   if(!reserved)throw Error('Не удалось создать отдельную папку для мира.');
  }catch(e){this.abandon();throw e;}
  this.destination=reserved;
  this.dirName=path.basename(reserved);
 }
 private assertSaves():void{
  this.game.assertCurrent();
  if(!same(this.savesIdentity,ordinaryDir(this.saves)))throw Error('Папка saves изменилась.');
 }
 private assertDir(dir:string):void{
  this.assertSaves();
  const owned=this.ownedDirs.get(dir);
  if(!owned||!same(owned.id,ordinaryDir(dir)))throw Error('Папка создаваемого мира изменилась.');
  const parent=path.dirname(dir);
  if(parent!==this.saves)this.assertDir(parent);
 }
 write(parts:readonly string[],buffer:Buffer):void{
  if(this.closed||!parts.length||parts.some(part=>!part||part==='.'||part==='..'||part!==path.basename(part)||/[\\/:]/.test(part)))throw Error('Некорректный путь публикации мира.');
  let dir=this.destination;
  this.assertDir(dir);
  for(const name of parts.slice(0,-1)){
   const child=path.join(dir,name);
   if(!this.ownedDirs.has(child)){
    // Even an empty directory supplied by someone else is never reused.
    this.assertDir(dir);fs.mkdirSync(child);
    this.ownedDirs.set(child,{name:child,id:identity(ordinaryDir(child))});
   }
   this.assertDir(child);dir=child;
  }
  const file=path.join(dir,parts[parts.length-1]!);
  this.assertDir(dir);
  const fd=fs.openSync(file,'wx',0o600);
  try{
   const created=fs.fstatSync(fd,{bigint:true});
   if(!created.isFile()||created.ino===0n||created.nlink!==1n)throw Error('Не удалось создать обычный файл мира.');
   const owned:OwnedFile={name:file,id:identity(created),verified:null};
   this.ownedFiles.push(owned);
   this.assertDir(dir);
   if(!same(owned.id,fs.lstatSync(file,{bigint:true})))throw Error('Файл создаваемого мира изменился.');
   fs.writeFileSync(fd,buffer);
   const after=fs.fstatSync(fd,{bigint:true});
   if(!same(owned.id,after)||after.size!==BigInt(buffer.length)||after.nlink!==1n)throw Error('Файл мира записан не полностью.');
   this.assertDir(dir);
   const written=fs.lstatSync(file,{bigint:true});
   if(!same(owned.id,written)||written.size!==after.size||written.mtimeNs!==after.mtimeNs||written.ctimeNs!==after.ctimeNs||written.nlink!==1n)throw Error('Файл создаваемого мира изменился.');
   owned.verified=Object.freeze({size:after.size,mtimeNs:after.mtimeNs,ctimeNs:after.ctimeNs});
  }finally{fs.closeSync(fd);}
 }
 /** Confirm that every published object belongs to this transaction, and no
  * external objects or changed files appeared before level.dat becomes visible. */
 verifyContents():void{
  if(this.closed)throw Error('Импорт уже завершён.');
  this.assertDir(this.destination);
  const children=new Map<string,Set<string>>([...this.ownedDirs.keys()].map(dir=>[dir,new Set<string>()]));
  for(const dir of this.ownedDirs.keys())if(dir!==this.destination)children.get(path.dirname(dir))?.add(path.basename(dir));
  for(const file of this.ownedFiles){
   this.assertDir(path.dirname(file.name));const st=fs.lstatSync(file.name,{bigint:true}),verified=file.verified;
   if(!verified||!same(file.id,st)||!st.isFile()||st.nlink!==1n||st.size!==verified.size||st.mtimeNs!==verified.mtimeNs||st.ctimeNs!==verified.ctimeNs)
    throw Error('Файл создаваемого мира изменился.');
   children.get(path.dirname(file.name))?.add(path.basename(file.name));
  }
  for(const [dir,expected] of children){
   this.assertDir(dir);const actual=fs.readdirSync(dir);
   if(actual.length!==expected.size||actual.some(name=>!expected.has(name)))throw Error('В создаваемом мире появились сторонние файлы.');
  }
 }
 finish():void{
  this.verifyContents();
  this.closed=true;
 }
 abandon():void{
  if(this.closed)return;this.closed=true;
  // Never recursively rm an unknown/replaced world or user's data. Remove
  // only our own regular files and empty directories whose parents are intact.
  for(const file of [...this.ownedFiles].reverse()){
   try{
    this.assertDir(path.dirname(file.name));
    const st=fs.lstatSync(file.name,{bigint:true});
    if(same(file.id,st)&&st.isFile()&&st.nlink===1n)fs.unlinkSync(file.name);
   }catch{/* Leave unknown identities alone. */}
  }
  for(const dir of [...this.ownedDirs.values()].reverse()){
   try{this.assertDir(dir.name);fs.rmdirSync(dir.name);this.ownedDirs.delete(dir.name);}catch{/* Nonempty or replaced: leave alone. */}
  }
  if(this.ownedSaves){try{this.assertSaves();fs.rmdirSync(this.saves);}catch{/* Leave nonempty/unknown root alone. */}}
 }
}
/** The UI's world list must not traverse symlinked saves or level.dat files. */
export function listWorldSaves(gameDir:string):{dirName:string;lastPlayed:number}[]{
 const game=captureWorldGame(gameDir),saves=path.join(game.dir,'saves');
 if(!statIfPresent(saves))return [];
 const savesId=identity(ordinaryDir(saves));
 const worlds:{dirName:string;lastPlayed:number}[]=[];
 for(const entry of fs.readdirSync(saves,{withFileTypes:true})){
  game.assertCurrent();
  if(!same(savesId,ordinaryDir(saves)))throw Error('Папка saves изменилась.');
  if(!entry.isDirectory()||entry.isSymbolicLink())continue;
  const dir=path.join(saves,entry.name),file=path.join(dir,'level.dat');
  try{
   const before=ordinaryDir(dir),level=fs.lstatSync(file,{bigint:true});
   if(level.isFile()&&!level.isSymbolicLink()&&compare(fs.realpathSync.native(file))===compare(file)&&same(identity(before),ordinaryDir(dir)))
    worlds.push({dirName:entry.name,lastPlayed:Number(level.mtimeMs)});
  }catch{/* Not an ordinary, currently available Java world. */}
 }
 return worlds.sort((a,b)=>b.lastPlayed-a.lastPlayed);
}
