import { net } from 'electron';
import { USER_AGENT,pool } from './download';
import { installSelectedWorldMap,type WorldMapInstallHooks,type WorldMapTarget } from './worldMapInstall';
import type {ImportedWorld} from './worldImport';
import { BETTER_WORLDS_PROJECT_ID,isMapId,localMapSearch,MAP_QUERY_LIMIT,parseMapReleaseLookup,
  type MapPackCandidate,type MapPackSearch } from '../shared/worldCatalog';
import { LOADERS,type Loader } from '../shared/types';
const API='https://api.modrinth.com/v2';
import { mapVersionFromApi,mapVersionsFromApi,lookupMapRelease,isRecord,type ExactMap } from './worldCatalogCore';
async function fetchMapJson(url:string):Promise<unknown>{
 const response=await net.fetch(url,{headers:{'User-Agent':USER_AGENT,Accept:'application/json'},redirect:'error',signal:AbortSignal.timeout(8_000)});
 if(!response.ok||response.redirected||response.url!==url||!response.body)throw new Error('Modrinth недоступен.');
 const reader=response.body.getReader(),parts:Uint8Array[]=[];let bytes=0;
 try{while(true){const {done,value}=await reader.read();if(done)break;if(!value)continue;bytes+=value.byteLength;
  if(bytes>2*1024**2)throw new Error('Ответ Modrinth слишком велик.');parts.push(value);}}
 finally{void reader.cancel().catch(()=>undefined);}
 return JSON.parse(Buffer.concat(parts).toString('utf8')) as unknown;
}
function publicMap({url:_url,sha1:_sha1,sha512:_sha512,...map}:ExactMap):MapPackCandidate{return map;}
function validTarget(target:{mcVersion:string;loader:Loader}):boolean{return typeof target.mcVersion==='string'&&/^[A-Za-z0-9_.-]{1,60}$/.test(target.mcVersion)&&LOADERS.includes(target.loader);}
export async function searchMapPacks(query:string,target:{mcVersion:string;loader:Loader}):Promise<MapPackSearch>{
 if(typeof query!=='string'||query.length>MAP_QUERY_LIMIT||!validTarget(target))throw new Error('Некорректный поиск карты.');
 const link=parseMapReleaseLookup(query);
 if(link.kind==='invalid')return {items:[],online:false,notice:'invalid-release-link'};
 if(link.kind==='release'){
  try{const exact=await lookupMapRelease(link,target,path=>fetchMapJson(API+path));
   return {items:exact?[publicMap(exact)]:[],online:true,notice:exact?'release-reviewed':'release-not-eligible'};
  }catch{return {items:[],online:false,notice:'release-metadata-unavailable'};}
 }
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
    const candidates=versions.slice(0,40).filter(v=>isRecord(v)&&Array.isArray(v.dependencies)&&v.dependencies.some(d=>isRecord(d)&&d.project_id===BETTER_WORLDS_PROJECT_ID));
    if(!candidates.length)return;
    const project=await fetchMapJson(`${API}/project/${id}`);
    // Keep distinct exact valid releases, including older ones a user may
    // prefer when their selected instance has a particular loader version.
    for(const exact of mapVersionsFromApi(project,candidates,id,target))found.set(exact.projectId+':'+exact.versionId,publicMap(exact));
  });
  return {items:[...found.values()],online:true};
 }catch{return {items:[...found.values()],online:false};}
}
/** Re-resolve every exact artifact independently of renderer metadata. */
export async function resolveMapPack(projectId:string,versionId:string,target:{mcVersion:string;loader:Loader}):Promise<ExactMap>{
 if(!isMapId(projectId)||!isMapId(versionId)||!validTarget(target))throw new Error('Некорректный идентификатор карты.');
 const [project,version]=await Promise.all([fetchMapJson(`${API}/project/${projectId}`),fetchMapJson(`${API}/version/${versionId}`)]);
 const map=mapVersionFromApi(project,version,target);
 if(!map||map.projectId!==projectId||map.versionId!==versionId)throw new Error('Не найдена подтверждённая версия карты для этой сборки. Откройте страницу автора.');
 if(map.fullPackOnly)throw new Error('В архиве карты есть дополнительные файлы или несколько миров. Установите полный модпак отдельно.');
 return map;
}
export async function downloadAndImportMap(map:ExactMap,gameDir:string,target:WorldMapTarget,hooks:Omit<WorldMapInstallHooks,'fetchArchive'|'tempRoot'|'timeoutMs'|'signal'>):Promise<ImportedWorld|null>{
 return installSelectedWorldMap(map,gameDir,target,{...hooks,fetchArchive:(url,options)=>{const headers=new Headers(options.headers);headers.set('User-Agent',USER_AGENT);return net.fetch(url,{...options,headers});}});
}
