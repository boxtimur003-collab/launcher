import { AUTHOR_MAP_PACKS,BETTER_WORLDS_PROJECT_ID,MAP_ARCHIVE_LIMIT,isMapId,safeMapImage,type MapPackCandidate } from '../shared/worldCatalog';
import type { Loader } from '../shared/types';
const SHA1=/^[a-f0-9]{40}$/i,SHA512=/^[a-f0-9]{128}$/i;
export const isRecord=(x:unknown):x is Record<string,unknown>=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const safeText=(x:unknown,max:number)=>typeof x==='string'?Array.from(x,c=>c.charCodeAt(0)<32||c.charCodeAt(0)===127?' ':c).join('').slice(0,max):'';
export interface ExactMap extends MapPackCandidate{url:string;sha1:string;sha512:string;}
export function mapVersionFromApi(project:unknown,version:unknown,target:{mcVersion:string;loader:Loader}):ExactMap|null{
 if(!isRecord(project)||!isRecord(version)||!isMapId(project.id)||project.project_type!=='modpack'||project.status!=='approved'||!isMapId(version.id)||
  version.project_id!==project.id||version.status!=='listed'||!Array.isArray(version.game_versions)||!version.game_versions.includes(target.mcVersion)||
  !Array.isArray(version.loaders)||!version.loaders.includes(target.loader)||!Array.isArray(version.dependencies)||!Array.isArray(version.files))return null;
 const curated=AUTHOR_MAP_PACKS.find(m=>m.projectId===project.id&&m.versionId===version.id&&m.mcVersion===target.mcVersion&&m.loader===target.loader);
 const marker=version.dependencies.some(d=>isRecord(d)&&d.project_id===BETTER_WORLDS_PROJECT_ID&&['required','optional','embedded'].includes(String(d.dependency_type)));
 if(!curated&&!marker)return null;
 const files=version.files.filter(f=>isRecord(f)&&typeof f.filename==='string'&&/\.mrpack$/i.test(f.filename));
 const file=files.find(f=>f.primary===true)??(files.length===1?files[0]:null);
 if(!file||typeof file.url!=='string'||typeof file.size!=='number'||!Number.isSafeInteger(file.size)||file.size<1||file.size>MAP_ARCHIVE_LIMIT||
  !isRecord(file.hashes)||typeof file.hashes.sha1!=='string'||!SHA1.test(file.hashes.sha1)||typeof file.hashes.sha512!=='string'||!SHA512.test(file.hashes.sha512))return null;
 let url:URL;try{url=new URL(file.url);}catch{return null;}
 if(url.protocol!=='https:'||url.hostname!=='cdn.modrinth.com'||url.port||url.username||url.password||url.search||url.hash||
  !url.pathname.startsWith(`/data/${project.id}/versions/${version.id}/`)||!url.pathname.endsWith('.mrpack'))return null;
 return {projectId:project.id,versionId:version.id,title:safeText(project.title,100)||curated?.title||'Карта',
  mcVersion:target.mcVersion,loader:target.loader,size:file.size,evidence:curated?'author-map':'better-worlds-marker',
  description:curated?.description??safeText(project.description,240),
  iconUrl:safeMapImage(project.icon_url,project.id)??undefined,
  gallery:Array.isArray(project.gallery)?[...new Set(project.gallery.slice(0,40).flatMap(g=>isRecord(g)?safeMapImage(g.url,project.id as string)??[]:[]))].slice(0,4):[],
  archiveListed:curated?.archiveListed,fullPackOnly:curated?.fullPackOnly,url:url.href,sha1:file.hashes.sha1.toLowerCase(),sha512:file.hashes.sha512.toLowerCase()};
}
