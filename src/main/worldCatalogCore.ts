import { AUTHOR_MAP_PACKS,BETTER_WORLDS_PROJECT_ID,MAP_ARCHIVE_LIMIT,isMapId,safeMapImage,type MapPackCandidate,type MapReleaseLookup } from '../shared/worldCatalog';
import type { Loader } from '../shared/types';
const SHA1=/^[a-f0-9]{40}$/i,SHA512=/^[a-f0-9]{128}$/i;
export const isRecord=(x:unknown):x is Record<string,unknown>=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const control=(c:string):boolean=>{const code=c.charCodeAt(0);return code<32||code>=127&&code<=159;};
const safeText=(x:unknown,max:number)=>typeof x==='string'?Array.from(x,c=>control(c)||/[\u202a-\u202e\u2066-\u2069]/.test(c)?' ':c).join('').slice(0,max).trim():'';
/** The active, single-world import accepts only the precise CDN artifact. Never
 * normalize a raw path into a different project/version or allow nested paths. */
function exactWorldArchiveUrl(raw:unknown,filename:unknown,projectId:string,versionId:string):string|null{
 if(typeof raw!=='string'||raw.length>2048||typeof filename!=='string'||filename.length>240)return null;
 const prefix=`https://cdn.modrinth.com/data/${projectId}/versions/${versionId}/`;
 if(!raw.startsWith(prefix)||(Array.from(raw).some(control)||/[\s\\?#]/.test(raw)))return null;
 const tail=raw.slice(prefix.length);
 if(!tail||tail.includes('/'))return null;
 try{
  const decoded=decodeURIComponent(tail);
  if(decoded!==filename||!/^.+\.mrpack$/i.test(decoded)||(Array.from(decoded).some(control)||/[\\/%?#]/.test(decoded))||/[. ]$/.test(decoded))return null;
  const url=new URL(raw);
  if(url.origin!=='https://cdn.modrinth.com'||url.username||url.password||url.search||url.hash)return null;
  return url.href;
 }catch{return null;}
}
export interface ExactMap extends MapPackCandidate{url:string;sha1:string;sha512:string;}
export function mapVersionFromApi(project:unknown,version:unknown,target:{mcVersion:string;loader:Loader}):ExactMap|null{
 if(!isRecord(project)||!isRecord(version)||!isMapId(project.id)||project.project_type!=='modpack'||project.status!=='approved'||!isMapId(version.id)||
  version.project_id!==project.id||version.status!=='listed'||!Array.isArray(version.game_versions)||!version.game_versions.includes(target.mcVersion)||
  !Array.isArray(version.loaders)||!version.loaders.includes(target.loader)||!Array.isArray(version.dependencies)||!Array.isArray(version.files))return null;
 // The author/central-directory record applies to a release, not to the loader
 // array returned by a later API response. Never lose a known full-pack-only flag.
 const curated=AUTHOR_MAP_PACKS.find(m=>m.projectId===project.id&&m.versionId===version.id);
 if(curated&&(curated.mcVersion!==target.mcVersion||curated.loader!==target.loader))return null;
 const marker=version.dependencies.some(d=>isRecord(d)&&d.project_id===BETTER_WORLDS_PROJECT_ID&&['required','optional','embedded'].includes(String(d.dependency_type)));
 if(!curated&&!marker)return null;
 if(version.files.length>64)return null;
 const records=version.files.filter(isRecord);
 const files=records.filter(f=>typeof f.filename==='string'&&/\.mrpack$/i.test(f.filename));
 const primaries=records.filter(f=>f.primary===true);
 const file=primaries.length===1&&files.includes(primaries[0])?primaries[0]:primaries.length===0&&files.length===1?files[0]:null;
 if(!file||typeof file.url!=='string'||typeof file.size!=='number'||!Number.isSafeInteger(file.size)||file.size<1||file.size>MAP_ARCHIVE_LIMIT||
  !isRecord(file.hashes)||typeof file.hashes.sha1!=='string'||!SHA1.test(file.hashes.sha1)||typeof file.hashes.sha512!=='string'||!SHA512.test(file.hashes.sha512))return null;
 const url=exactWorldArchiveUrl(file.url,file.filename,project.id,version.id);
 if(!url)return null;
 return {projectId:project.id,versionId:version.id,title:safeText(project.title,100)||curated?.title||'Карта',
  mcVersion:target.mcVersion,loader:target.loader,versionLabel:safeText(version.version_number,80)||safeText(version.name,80)||undefined,size:file.size,evidence:curated?'author-map':'better-worlds-marker',
  description:curated?.description??safeText(project.description,240),
  iconUrl:safeMapImage(project.icon_url,project.id)??undefined,
  gallery:Array.isArray(project.gallery)?[...new Set(project.gallery.slice(0,40).flatMap(g=>isRecord(g)?safeMapImage(g.url,project.id as string)??[]:[]))].slice(0,4):[],
  archiveListed:curated?.archiveListed,fullPackOnly:curated?.fullPackOnly,url,sha1:file.hashes.sha1.toLowerCase(),sha512:file.hashes.sha512.toLowerCase()};
}

/** Keep up to three distinct exact releases for a project, not just the first
 * advertised version. The UI can show the precise release selected for review. */
export function mapVersionsFromApi(project:unknown,versions:unknown,requestedProjectId:string,target:{mcVersion:string;loader:Loader}):readonly ExactMap[]{
 if(!isMapId(requestedProjectId)||!Array.isArray(versions))return [];
 const found:ExactMap[]=[],seen=new Set<string>();
 for(const candidate of versions.slice(0,40)){
  const map=mapVersionFromApi(project,candidate,target);
  if(!map||map.projectId!==requestedProjectId||seen.has(map.versionId))continue;
  seen.add(map.versionId);found.push(map);if(found.length===3)break;
 }
 return found;
}

/** Explicit release discovery uses only project/version API paths. The returned
 * metadata must bind the supplied slug or ID to the exact listed release. */
export async function lookupMapRelease(link:Extract<MapReleaseLookup,{kind:'release'}>,target:{mcVersion:string;loader:Loader},fetchJson:(path:string)=>Promise<unknown>):Promise<ExactMap|null>{
 if(!/^[A-Za-z0-9_-]{1,64}$/.test(link.projectRef)||!isMapId(link.versionId))return null;
 const [project,version]=await Promise.all([fetchJson('/project/'+link.projectRef),fetchJson('/version/'+link.versionId)]);
 if(!isRecord(project)||!isRecord(version)||version.id!==link.versionId||(![project.id,project.slug].includes(link.projectRef)))return null;
 return mapVersionFromApi(project,version,target);
}
