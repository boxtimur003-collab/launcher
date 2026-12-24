/** Confined updater cleanup. Only previewed, exact-name files in a known cache
 * or verified portable directory are candidates. Never recurse, never remove
 * directories, symlinks, junctions or hard links, never path-unlink in production.
 * The Windows implementation must compare/delete via the opened file handle. */
import * as fs from 'node:fs/promises';
import path from 'node:path';
import type { Stats } from 'node:fs';
import { isNewerVersion } from './commits';
import type { CleanupResult } from '../shared/types';
export interface NativeCleanupFile {
  path:string; fingerprint:string; size:number;
}
export interface CleanupHandleOps {
  inspect(paths:readonly string[]):Promise<(NativeCleanupFile|null)[]>;
  remove(files:readonly NativeCleanupFile[]):Promise<boolean[]>;
}
export interface CleanupOptions {
 home:string; localAppData?:string; portableDir?:string; portableFile?:string; version:string;
}
interface Candidate {path:string;label:string;stamp:string;size:number;native:NativeCleanupFile}
export interface CleanupPreview {entries:Candidate[];skipped:number;limited:boolean}
const MAX_FILES=20,MAX_SCAN=512,MAX_BYTES=4*1024**3;
const windows=process.platform==='win32';
const norm=(s:string)=>{const p=path.normalize(s);return windows?p.toLowerCase():p;};
const equal=(a:string,b:string)=>norm(a)===norm(b);
const version=/^\d+\.\d+\.\d+$/;
const portableName=/^(?:TimorLauncher|TimurCalls)-(\d+\.\d+\.\d+)-portable\.exe$/i;
const cacheName=/^(?:temp-)?(?:TimorLauncher|TimurCalls)-(?:Setup-\d+\.\d+\.\d+|\d+\.\d+\.\d+-(?:setup|portable))\.exe(?:\.blockmap)?$/i;
const cacheMetadata=new Set(['update-info.json','current.blockmap','new.blockmap']);
const recognizedCache=(name:string)=>cacheName.test(name)||cacheMetadata.has(name.toLowerCase());
const safeName=(n:string)=>n.length>0&&n.length<=120&&!/[<>:"/\\|?*\x00-\x1f]/.test(n)&&path.basename(n)===n&&!n.endsWith('.')&&!n.endsWith(' '); // eslint-disable-line no-control-regex
const absolute=(p:string)=>path.isAbsolute(p)&&equal(path.resolve(p),p)&&(!windows||/^[A-Za-z]:\\/.test(p));
function isMissing(e:unknown):boolean {return (e as NodeJS.ErrnoException)?.code==='ENOENT';}
async function checkedDirectory(p:string):Promise<boolean>{
 if(!absolute(p))return false;
 try{
  const root=path.parse(p).root,parts=path.relative(root,p).split(path.sep).filter(Boolean);
  let current=root;
  for(const part of ['',...parts]){
   if(part)current=path.join(current,part);
   const st=await fs.lstat(current);
   if(st.isSymbolicLink()||!st.isDirectory()||!equal(await fs.realpath(current),current))return false;
  }
  return true;
 }catch{return false;}
}
const fileStamp=(s:Stats)=>[s.dev,s.ino,s.size,s.mtimeMs,s.ctimeMs,s.birthtimeMs,s.nlink].join(':');
async function checkedFile(p:string):Promise<Stats|null>{
 if(!absolute(p)||!safeName(path.basename(p))||!await checkedDirectory(path.dirname(p)))return null;
 try{
  const st=await fs.lstat(p);
  return st.isFile()&&!st.isSymbolicLink()&&st.nlink===1&&Number.isSafeInteger(st.size)&&st.size>=0&&st.size<=MAX_BYTES&&equal(await fs.realpath(p),p)?st:null;
 }catch{return null;}
}
async function scan(dir:string,accept:(name:string)=>boolean,label:string,add:(file:string,label:string)=>Promise<void>):Promise<{skipped:number;limited:boolean}>{
 if(!await checkedDirectory(dir))return {skipped:await fs.lstat(dir).then(()=>1,()=>0),limited:false};
 let skipped=0,limited=false,seen=0;
 try{
  // Exactly one directory; never descend through a Dirent.
  for await(const entry of await fs.opendir(dir)){
   if(++seen>MAX_SCAN){limited=true;break;}
   if(!safeName(entry.name)||!accept(entry.name))continue;
   if(!entry.isFile()||entry.isSymbolicLink()){skipped++;continue;}
   if(!await checkedDirectory(dir)){skipped++;break;}
   await add(path.join(dir,entry.name),label+' / '+entry.name);
  }
 }catch(e){if(!isMissing(e))skipped++;}
 return {skipped,limited};
}
/** Renderer never supplies paths. LOCALAPPDATA must equal the user's canonical
 * AppData/Local and is not accepted as an arbitrary directory from an env var.
 * Portable cleanup requires a valid exact current portable executable. */
export async function previewCleanup(o:CleanupOptions,ops:CleanupHandleOps):Promise<CleanupPreview>{
 const initial:{path:string;label:string;stamp:string;size:number}[]=[];
 let skipped=0,limited=false;
 const add=async(p:string,label:string)=>{
  if(initial.length>=MAX_FILES){limited=true;return;}
  const st=await checkedFile(p);
  if(!st){skipped++;return;}
  initial.push({path:p,label,stamp:fileStamp(st),size:st.size});
 };
 if(o.localAppData){
  const expected=path.join(o.home,'AppData','Local');
  if(absolute(o.home)&&absolute(o.localAppData)&&equal(expected,o.localAppData)&&await checkedDirectory(expected)){
   for(const name of ['timorlauncher-updater','timurcalls-updater']){
    const dir=path.join(expected,name);
    if(!await checkedDirectory(dir)){
      if(await fs.lstat(dir).then(()=>true,()=>false))skipped++;
      continue;
    }
    for(const [sub,label] of [[dir,name],[path.join(dir,'pending'),name+' / pending']]){
      const r=await scan(sub,recognizedCache,label,add);skipped+=r.skipped;limited||=r.limited;
    }
   }
  }else skipped++;
 }
 if(o.portableDir||o.portableFile){
  const dir=o.portableDir,file=o.portableFile;
  if(dir&&file&&absolute(dir)&&absolute(file)&&equal(path.dirname(file),dir)&&version.test(o.version)&&portableName.exec(path.basename(file))?.[1]===o.version&&await checkedFile(file)){
    const r=await scan(dir,n=>{const m=portableName.exec(n);return !!m&&isNewerVersion(o.version,m[1]!)&&!equal(path.join(dir,n),file);},'Portable',add);
    skipped+=r.skipped;limited||=r.limited;
  }else skipped++;
 }
 const native=initial.length?await ops.inspect(initial.map(x=>x.path)):[];
 if(native.length!==initial.length)throw Error('Не удалось безопасно проверить файлы обновлений.');
 const entries:Candidate[]=[];
 for(let i=0;i<initial.length;i++){
  const item=initial[i]!,info=native[i],st=await checkedFile(item.path);
  if(!info||!equal(info.path,item.path)||info.size!==item.size||!info.fingerprint||!st||fileStamp(st)!==item.stamp){skipped++;continue;}
  entries.push({...item,native:info});
 }
 return {entries,skipped,limited};
}
/** Native helper reopens by the exact preview path, rejects reparse/hard link
 * attributes, verifies final opened-handle path and Win32 identity, then marks
 * THAT handle for deletion. No unchecked fs.rm/unlink fallback. A path swap
 * after this JS recheck cannot redirect the delete to an unpreviewed file. */
export async function commitCleanup(preview:CleanupPreview,ops:CleanupHandleOps):Promise<CleanupResult>{
 const valid:Candidate[]=[];
 let skipped=preview.skipped,removed=0,freed=0;
 for(const item of preview.entries){
  const current=await checkedFile(item.path);
  if(!current||fileStamp(current)!==item.stamp||current.size!==item.size){skipped++;continue;}
  valid.push(item);
 }
 const result=valid.length?await ops.remove(valid.map(x=>x.native)):[];
 if(result.length!==valid.length)throw Error('Не удалось подтвердить очистку.');
 for(let i=0;i<valid.length;i++){
  const item=valid[i]!;
  if(!result[i]){skipped++;continue;}
  // Count as freed only if the exact approved pathname is actually absent;
  // no second deletion/follow-up traversal if a new entry appeared.
  if(!await checkedDirectory(path.dirname(item.path))){skipped++;continue;}
  try{await fs.lstat(item.path);skipped++;}
  catch(e){if(isMissing(e)){removed++;freed+=item.size;}else skipped++;}
 }
 return {freed,removed,skipped,cancelled:false,limited:preview.limited};
}
export function canceledCleanup(preview:CleanupPreview):CleanupResult{return {freed:0,removed:0,skipped:preview.skipped,cancelled:true,limited:preview.limited};}
