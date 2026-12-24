import { net } from 'electron';
import fs from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import os from 'node:os';
import { USER_AGENT,type Report,pool } from './download';
import { importWorldMrpack,type ImportedWorld } from './worldImport';
import { BETTER_WORLDS_PROJECT_ID,isMapId,localMapSearch,
  type MapPackCandidate,type MapPackSearch } from '../shared/worldCatalog';
import { LOADERS,type Loader } from '../shared/types';
const API='https://api.modrinth.com/v2';
import { mapVersionFromApi,isRecord,type ExactMap } from './worldCatalogCore';
async function fetchMapJson(url:string):Promise<unknown>{
 const response=await net.fetch(url,{headers:{'User-Agent':USER_AGENT,Accept:'application/json'},redirect:'error',signal:AbortSignal.timeout(8_000)});
 if(!response.ok||!response.body)throw new Error('Modrinth недоступен.');
 const reader=response.body.getReader(),parts:Uint8Array[]=[];let bytes=0;
 try{while(true){const {done,value}=await reader.read();if(done)break;if(!value)continue;bytes+=value.byteLength;
  if(bytes>2*1024**2)throw new Error('Ответ Modrinth слишком велик.');parts.push(value);}}
 finally{void reader.cancel().catch(()=>undefined);}
 return JSON.parse(Buffer.concat(parts).toString('utf8')) as unknown;
}
function publicMap({url:_url,sha1:_sha1,sha512:_sha512,...map}:ExactMap):MapPackCandidate{return map;}
function validTarget(target:{mcVersion:string;loader:Loader}):boolean{return typeof target.mcVersion==='string'&&/^[A-Za-z0-9_.-]{1,60}$/.test(target.mcVersion)&&LOADERS.includes(target.loader);}
export async function searchMapPacks(query:string,target:{mcVersion:string;loader:Loader}):Promise<MapPackSearch>{
 if(typeof query!=='string'||query.length>100||!validTarget(target))throw new Error('Некорректный поиск карты.');
 const local=localMapSearch(query),found=new Map(local.map(m=>[m.projectId+':'+m.versionId,m]));
 // Curated browse works offline. A user-entered query additionally searches official
 // modpack projects and retains ONLY exact versions bearing Better Worlds marker.
 if(!query.trim())return {items:local,online:false};
 try{
  const args=new URLSearchParams({query:query.trim(),facets:JSON.stringify([['project_type:modpack'],[`versions:${target.mcVersion}`]]),limit:'12'});
  const data=await fetchMapJson(API+'/search?'+args.toString());
  if(!isRecord(data)||!Array.isArray(data.hits))throw new Error('Некорректный ответ Modrinth.');
  const ids=data.hits.slice(0,12).flatMap(h=>isRecord(h)&&isMapId(h.project_id)?[h.project_id]:[]);
  await pool([...new Set(ids)],2,async id=>{
    const versions=await fetchMapJson(`${API}/project/${id}/version?game_versions=${encodeURIComponent(JSON.stringify([target.mcVersion]))}&loaders=${encodeURIComponent(JSON.stringify([target.loader]))}`);
    if(!Array.isArray(versions))return;
    const candidate=versions.find(v=>isRecord(v)&&Array.isArray(v.dependencies)&&v.dependencies.some(d=>isRecord(d)&&d.project_id===BETTER_WORLDS_PROJECT_ID));
    if(!candidate)return;
    const project=await fetchMapJson(`${API}/project/${id}`);
    const exact=mapVersionFromApi(project,candidate,target);
    if(exact)found.set(exact.projectId+':'+exact.versionId,publicMap(exact));
  });
  return {items:[...found.values()],online:true};
 }catch{return {items:[...found.values()],online:false};}
}
/** Re-resolve every exact artifact independently of renderer metadata. */
export async function resolveMapPack(projectId:string,versionId:string,target:{mcVersion:string;loader:Loader}):Promise<ExactMap>{
 if(!isMapId(projectId)||!isMapId(versionId)||!validTarget(target))throw new Error('Некорректный идентификатор карты.');
 const [project,version]=await Promise.all([fetchMapJson(`${API}/project/${projectId}`),fetchMapJson(`${API}/version/${versionId}`)]);
 const map=mapVersionFromApi(project,version,target);
 if(!map)throw new Error('Не найдена подтверждённая версия карты для этой сборки. Откройте страницу автора.');
 if(map.fullPackOnly)throw new Error('В архиве карты есть дополнительные файлы или несколько миров. Установите полный модпак отдельно.');
 return map;
}
export async function downloadAndImportMap(map:ExactMap,gameDir:string,target:{mcVersion:string;loader:Loader;loaderVersion:string|null},report:Report):Promise<ImportedWorld>{
 const temp=await fs.mkdtemp(path.join(os.tmpdir(),'timor-map-'));
 const file=path.join(temp,'world.mrpack');
 try{
  const available=await fs.statfs(temp,{bigint:true});if(available.bavail*available.bsize<BigInt(map.size)+64n*1024n*1024n)throw new Error('Недостаточно места для скачивания карты.');
  const destination=await fs.open(file,'wx',0o600);
  try{
   report('Скачиваем официальный архив карты…',0);
   const response=await net.fetch(map.url,{headers:{'User-Agent':USER_AGENT},redirect:'error',signal:AbortSignal.timeout(10*60_000)});
   if(!response.ok||!response.body)throw new Error('Modrinth не отдал файл карты.');
   const reader=response.body.getReader(),h1=createHash('sha1'),h512=createHash('sha512');
   let read=0,last=0;
   try{while(true){
    const {done,value}=await reader.read();if(done)break;if(!value)continue;
    if(read+value.byteLength>map.size)throw new Error('Размер файла превысил опубликованный.');
    const {bytesWritten}=await destination.write(value,0,value.byteLength,read);
    if(bytesWritten!==value.byteLength)throw new Error('Не удалось записать файл карты.');
    read+=bytesWritten;h1.update(value);h512.update(value);
    if(Date.now()-last>250){last=Date.now();report('Скачиваем архив…',Math.floor(read/map.size*80));}
   }}finally{void reader.cancel().catch(()=>undefined);}
   if(read!==map.size||h1.digest('hex')!==map.sha1||h512.digest('hex')!==map.sha512)throw new Error('Размер или контрольная сумма архива не совпадает.');
  }finally{await destination.close();}
  report('Проверяем level.dat, версию и зависимости…',85);
  const result=await importWorldMrpack(gameDir,file,target);
  report('Мир установлен',100);return result;
 }finally{await fs.rm(temp,{recursive:true,force:true});}
}
