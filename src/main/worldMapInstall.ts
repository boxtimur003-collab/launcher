/** Active guarded single-world transaction. Only the exact official Modrinth
 * .mrpack is downloaded. No nested references, executable mods, full-pack
 * provisioning, or user instance writes before the second native approval. */
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {MAP_ARCHIVE_LIMIT,isMapId,mapMatchesTarget} from '../shared/worldCatalog';
import {LOADERS,type Loader} from '../shared/types';
import type {ExactMap} from './worldCatalogCore';
import {importWorldMrpack,type ImportedWorld,type MapArchiveProof,type WorldInstallReview} from './worldImport';
import {captureWorldGame} from './worldSaveWriter';
import type {Report} from './download';

export type WorldMapTarget=Readonly<{mcVersion:string;loader:Loader;loaderVersion:string|null}>;
export interface WorldArchiveReview {readonly projectId:string;readonly versionId:string;readonly title:string;readonly archiveBytes:number;}
export interface WorldMapInstallHooks {
 readonly fetchArchive:(url:string,options:RequestInit)=>Promise<Response>;
 readonly confirmDownload:(summary:Readonly<WorldArchiveReview>)=>Promise<boolean>;
 readonly confirmWorld:(summary:Readonly<WorldInstallReview>)=>Promise<boolean>;
 readonly assertCurrent:()=>void|Promise<void>;
 readonly report:Report;
 /** Test injection only; active IPC never passes these from user or renderer. */
 readonly tempRoot?:string;
 readonly signal?:AbortSignal;
 readonly timeoutMs?:number;
}
type Stat=Awaited<ReturnType<typeof fs.lstat>>;
const HEX1=/^[a-f0-9]{40}$/i,HEX512=/^[a-f0-9]{128}$/i;
function ensure(ok:unknown,message='Операция установки карты недоступна.'):asserts ok{if(!ok)throw Error(message);}
const same=(a:Stat,b:Stat):boolean=>a.dev===b.dev&&a.ino===b.ino&&a.ino!==0&&a.birthtimeMs===b.birthtimeMs&&!b.isSymbolicLink();
const check=(signal:AbortSignal):void=>{if(signal.aborted)throw signal.reason??Error('Операция отменена.');};
function abortable<T>(operation:Promise<T>,signal:AbortSignal):Promise<T>{
 if(signal.aborted){void operation.catch(()=>undefined);return Promise.reject(signal.reason??Error('Операция отменена.'));}
 return new Promise<T>((resolve,reject)=>{
  const abort=()=>{signal.removeEventListener('abort',abort);reject(signal.reason??Error('Операция отменена.'));};
  signal.addEventListener('abort',abort,{once:true});
  operation.then(v=>{signal.removeEventListener('abort',abort);resolve(v);},e=>{signal.removeEventListener('abort',abort);reject(e);});
  if(signal.aborted)abort();
 });
}
function checkedMap(map:ExactMap,target:WorldMapTarget):Readonly<ExactMap>{
 ensure(typeof target.mcVersion==='string'&&/^[A-Za-z0-9_.-]{1,60}$/.test(target.mcVersion)&&LOADERS.includes(target.loader)&&map&&!map.fullPackOnly&&map.evidence==='better-worlds-marker'&&isMapId(map.projectId)&&isMapId(map.versionId)&&mapMatchesTarget(map,target),
  'Этот выпуск требует полную сборку или не совпадает с выбранными Minecraft и загрузчиком.');
 ensure(target.loader==='vanilla'?target.loaderVersion===null:typeof target.loaderVersion==='string'&&target.loaderVersion.trim().length>0,'Нужна точная версия загрузчика выбранной сборки.');
 ensure(typeof map.url==='string'&&map.url.length<=2048&&Number.isSafeInteger(map.size)&&map.size>0&&map.size<=MAP_ARCHIVE_LIMIT&&HEX1.test(map.sha1)&&HEX512.test(map.sha512),
  'Нет точного архива и контрольных сумм карты.');
 const prefix=`https://cdn.modrinth.com/data/${map.projectId}/versions/${map.versionId}/`,tail=map.url.slice(prefix.length);
 let decoded='';try{decoded=decodeURIComponent(tail);}catch{/* rejected below */}
 ensure(map.url.startsWith(prefix)&&!tail.includes('/')&&decoded&&/^.+\.mrpack$/i.test(decoded)&&!/[\\/%?#]/.test(decoded)&&!Array.from(decoded).some(c=>{const code=c.charCodeAt(0);return code<32||code>=127&&code<=159;}),'Неоднозначный адрес официального архива карты.');
 const url=new URL(map.url);
 ensure(url.href===map.url&&url.origin==='https://cdn.modrinth.com'&&!url.search&&!url.hash&&!url.username&&!url.password,'Неоднозначный адрес официального архива карты.');
 return Object.freeze({...map,sha1:map.sha1.toLowerCase(),sha512:map.sha512.toLowerCase()});
}
/** Keep the payload in one exclusively owned temporary regular file. Cleanup
 * only the same file and empty same directory, not arbitrary renamed content. */
async function withVerifiedDownload<T>(map:Readonly<ExactMap>,hooks:WorldMapInstallHooks,signal:AbortSignal,use:(file:string,proof:MapArchiveProof)=>Promise<T>):Promise<T>{
 const parent=path.resolve(hooks.tempRoot??os.tmpdir()),root=await fs.lstat(parent);
 ensure(root.isDirectory()&&!root.isSymbolicLink()&&root.ino!==0,'Временная папка карты недоступна.');
 const available=await fs.statfs(parent,{bigint:true});
 ensure(available.bavail*available.bsize>=BigInt(map.size)+64n*1024n*1024n,'Недостаточно места для скачивания карты.');
 const dir=await fs.mkdtemp(path.join(parent,'timor-map-')),dirId=await fs.lstat(dir),file=path.join(dir,'world.mrpack');let fileId:Stat|null=null;
 const currentDir=async()=>same(root,await fs.lstat(parent))&&same(dirId,await fs.lstat(dir));
 try{
  ensure(await currentDir(),'Временная папка карты изменилась.');
  const fd=await fs.open(file,'wx+',0o600);
  try{
   fileId=await fd.stat();ensure(fileId.isFile()&&fileId.ino!==0,'Не удалось создать временный файл карты.');
   check(signal);
   hooks.report('Скачиваем точный официальный архив карты…',0);
   const request=hooks.fetchArchive(map.url,{method:'GET',redirect:'error',signal,headers:{'Accept-Encoding':'identity'}});
   void request.then(response=>{if(signal.aborted)void response.body?.cancel().catch(()=>undefined);},()=>undefined);
   const response=await abortable(request,signal);
   try{
    ensure(response.ok&&!response.redirected&&response.url===map.url&&response.body,'Modrinth не отдал точный архив карты.');
    const length=response.headers.get('content-length'),encoding=response.headers.get('content-encoding');
    ensure(length===null||/^\d+$/.test(length)&&Number(length)===map.size,'Опубликованный размер архива не совпадает.');
    ensure(!encoding||encoding.toLowerCase()==='identity','Неожиданное кодирование архива карты.');
   }catch(e){void response.body?.cancel().catch(()=>undefined);throw e;}
   const reader=response.body!.getReader(),h1=createHash('sha1'),h512=createHash('sha512');let read=0,last=0;
   try{
    while(true){
     const {done,value}=await abortable(reader.read(),signal);if(done)break;if(!value)continue;
     ensure(value instanceof Uint8Array&&value.byteLength<=map.size-read,'Размер файла превысил опубликованный.');
     let offset=0;
     while(offset<value.byteLength){check(signal);const count=(await fd.write(value,offset,value.byteLength-offset,read+offset)).bytesWritten;ensure(count>0&&count<=value.byteLength-offset,'Не удалось записать файл карты.');offset+=count;}
     read+=value.byteLength;h1.update(value);h512.update(value);
     if(Date.now()-last>250){last=Date.now();hooks.report('Скачиваем архив…',Math.floor(read/map.size*70));}
    }
    check(signal);
    ensure(read===map.size&&h1.digest('hex')===map.sha1&&h512.digest('hex')===map.sha512,'Размер или контрольные суммы архива карты не совпадают.');
   }finally{void reader.cancel().catch(()=>undefined);}
   ensure(await currentDir()&&same(fileId,await fs.lstat(file))&&same(fileId,await fd.stat()),'Временный файл карты изменился.');
  }finally{await fd.close();}
  check(signal);await hooks.assertCurrent();
  return await use(file,Object.freeze({size:map.size,sha1:map.sha1,sha512:map.sha512}));
 }finally{
  try{if(await currentDir()){if(fileId&&same(fileId,await fs.lstat(file)))await fs.unlink(file);await fs.rmdir(dir);}}
  catch{/* Unknown identity or nonempty directory is not recursively removed. */}
 }
}
/** The native main process calls this once for a reviewed exact map and selected
 * instance. Both permissions originate from native callbacks, not renderer
 * boolean flags. Passing a fake transport is used only in offline tests. */
export async function installSelectedWorldMap(input:ExactMap,gameDir:string,targetInput:WorldMapTarget,hooks:WorldMapInstallHooks):Promise<ImportedWorld|null>{
 const target=Object.freeze({...targetInput}),map=checkedMap(input,target),game=captureWorldGame(gameDir);
 const assertCurrent=async()=>{if(hooks.signal)check(hooks.signal);await hooks.assertCurrent();game.assertCurrent();};
 await assertCurrent();
 if(await hooks.confirmDownload(Object.freeze({projectId:map.projectId,versionId:map.versionId,title:map.title,archiveBytes:map.size}))!==true)return null;
 await assertCurrent();
 const timeout=hooks.timeoutMs??10*60_000;
 ensure(Number.isSafeInteger(timeout)&&timeout>0&&timeout<=15*60_000,'Недопустимый срок скачивания карты.');
 const limit=AbortSignal.timeout(timeout),signal=hooks.signal?AbortSignal.any([hooks.signal,limit]):limit;
 // The network deadline ends at the download/verification boundary. The final
 // native confirmation may take time; no network continues while it is open.
 return withVerifiedDownload(map,hooks,signal,async(file,proof)=>{
  await assertCurrent();hooks.report('Проверяем содержимое, level.dat и обязательные зависимости…',75);
  const reviewCurrent=async()=>{if(hooks.signal)check(hooks.signal);await assertCurrent();};
  const result=await importWorldMrpack(game.dir,file,target,proof,{
   assertCurrent:reviewCurrent,
   confirm:async summary=>{await reviewCurrent();hooks.report('Мир проверен. Ожидаю подтверждение установки…',90);return hooks.confirmWorld(summary);}
  });
  if(result)hooks.report('Мир установлен',100);
  return result;
 });
}
