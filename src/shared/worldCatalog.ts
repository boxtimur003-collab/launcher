import type { Loader } from './types';
import { WORLD_CATALOG_ARTWORK } from './worldCatalogArtwork';
/** Modrinth does not have a native world project type. These are author-declared map-bearing modpacks. */
export interface MapPackCandidate {
  projectId:string; versionId:string; title:string; mcVersion:string; loader:Loader; versionLabel?:string;
  size:number; evidence:'author-map'|'better-worlds-marker'; description:string;
  /** Public ZIP central directory contains level.dat (not a full content/hash validation). */
  archiveListed?:true;
  /** Known archive has required non-world overrides or multiple worlds. */
  fullPackOnly?:true;
  iconUrl?:string;
  gallery?:string[];
}
export type MapSearchNotice='invalid-release-link'|'release-not-eligible'|'release-metadata-unavailable'|'release-reviewed';
export interface MapPackSearch {items:MapPackCandidate[];online:boolean;notice?:MapSearchNotice;}
export const MAP_QUERY_LIMIT=180;
export type MapReleaseLookup={kind:'query'}|{kind:'invalid'}|{kind:'release';projectRef:string;versionId:string};
/** Treat URL-like input separately; never turn a pasted URL into a fetch target.
 * Only canonical HTTPS release links with the exact base62 version ID qualify. */
export function parseMapReleaseLookup(input:string):MapReleaseLookup{
 const raw=input.trim();
 if(!/^(?:[a-z][a-z0-9+.-]*:|\/\/|(?:www\.)?modrinth\.com(?:[/:]|$))/i.test(raw))return {kind:'query'};
 const match=/^https:\/\/modrinth\.com\/modpack\/([A-Za-z0-9_-]{1,64})\/version\/([A-Za-z0-9]{8})\/?$/.exec(raw);
 return raw.length<=MAP_QUERY_LIMIT&&match?{kind:'release',projectRef:match[1],versionId:match[2]}:{kind:'invalid'};
}
export const BETTER_WORLDS_PROJECT_ID='RTVJw4FT';
export const MAP_ARCHIVE_LIMIT=384*1024*1024;
const ID=/^[A-Za-z0-9]{8}$/;
export function isMapId(value:unknown):value is string{return typeof value==='string'&&ID.test(value);}
export function safeMapImage(value:unknown,projectId:string):string|null{
 if(!isMapId(projectId)||typeof value!=='string'||value.length>500)return null;
 try{const u=new URL(value);return u.protocol==='https:'&&u.hostname==='cdn.modrinth.com'&&!u.port&&!u.username&&!u.password&&!u.search&&!u.hash&&
  u.pathname.startsWith('/data/'+projectId+'/')&&/^[a-zA-Z0-9._/-]+\.(?:webp|png|jpe?g)$/i.test(u.pathname)&&!u.pathname.includes('..')?u.href:null;}catch{return null;}
}
export function mapPackPage(projectId:string,versionId?:string):string{
 return isMapId(projectId)&&(!versionId||isMapId(versionId))?`https://modrinth.com/modpack/${projectId}${versionId?'/version/'+versionId:''}`:'';
}
/** Public author descriptions, exact API version IDs / version+loader / primary size checked 2026-12-24.
 * ZIP central directory range checks for eight show saves/.../level.dat and non-world overrides; Moon carries two saves. This is not a full download/hash validation. PROTOCOL explicitly includes the playable world according to the official author description; its archive range could not be checked. Standalone import is deliberately disabled; use the author’s complete modpack.
 */
export const AUTHOR_MAP_PACKS:readonly MapPackCandidate[]=[
 {archiveListed:true,fullPackOnly:true,projectId:'nvu0RURV',versionId:'Vi0go3mr',title:'Castle — exaroton Parkour Challenge',mcVersion:'1.20.1',loader:'fabric',size:71619953,description:'Паркур-карта «Castle» от команды exaroton для Gamescom 2024.',evidence:'author-map'},
 {archiveListed:true,fullPackOnly:true,projectId:'LyLmHN6Y',versionId:'zYQiNumt',title:'Moon — exaroton Parkour Challenge',mcVersion:'1.20.1',loader:'fabric',size:64333649,description:'Паркур-карта «Moon» от команды exaroton для Gamescom 2024.',evidence:'author-map'},
 {archiveListed:true,fullPackOnly:true,projectId:'HeoMgYNm',versionId:'igGwniEY',title:'Survival — exaroton Parkour Challenge',mcVersion:'1.20.1',loader:'fabric',size:147551069,description:'Паркур-карта «Survival» от команды exaroton для Gamescom 2024.',evidence:'author-map'},
 {archiveListed:true,fullPackOnly:true,projectId:'kbM0NzHW',versionId:'aQp88Fok',title:'Pirates — exaroton Parkour Challenge',mcVersion:'1.20.1',loader:'fabric',size:86391668,description:'Паркур-карта «Pirates» от команды exaroton для Gamescom 2024.',evidence:'author-map'},
 {archiveListed:true,fullPackOnly:true,projectId:'CPOnO16c',versionId:'kiuyg5l5',title:'Mine — exaroton Parkour Challenge',mcVersion:'1.20.1',loader:'fabric',size:108633321,description:'Паркур-карта «Mine» от команды exaroton для Gamescom 2024.',evidence:'author-map'},
 {archiveListed:true,fullPackOnly:true,projectId:'pKF1IleB',versionId:'wwPcOF8F',title:'Creative Co-Operation',mcVersion:'1.21.1',loader:'neoforge',size:82263941,description:'Кооперативные испытания в древнем святилище, по описанию автора.',evidence:'author-map'},
 {archiveListed:true,fullPackOnly:true,projectId:'Qwawo5kw',versionId:'xJEymk9x',title:'Secret Temple',mcVersion:'1.21.4',loader:'fabric',size:19031699,description:'Карта с испытаниями в руинах храма; версия 1.21.4 указана в API, имя файла содержит 1.20.1 — уточните у автора.',evidence:'author-map'},
 {fullPackOnly:true,projectId:'YVJZPixy',versionId:'5YZykiHN',title:'PROTOCOL 8-0-8 — Sci-Fi Map',mcVersion:'1.20.1',loader:'forge',size:341383982,description:'Сюжетная научно-фантастическая карта с механическими головоломками Create. Автор прямо указывает, что игровой мир входит в модпак; перечень архива не проверен.',evidence:'author-map'},
 {archiveListed:true,fullPackOnly:true,projectId:'stcQDOlm',versionId:'KY9AMmAa',title:'Next-generation Skyblock',mcVersion:'1.20.1',loader:'fabric',size:4070291,description:'Приключение Skyblock с изменённой картой, заявленное автором.',evidence:'author-map'},
];
export function mapReleaseLabel(map:MapPackCandidate):string{
 return map.versionLabel?map.versionLabel+' · '+map.versionId:map.versionId;
}
export function mapMatchesTarget(map:MapPackCandidate,target:{mcVersion:string;loader:Loader}):boolean{
 return map.mcVersion===target.mcVersion&&map.loader===target.loader;
}
/** UI classification is deliberately distinct from a successful archive check.
 * A version match alone never means the map is safe or ready to install. */
export type MapInstallStatus='full-pack'|'different-target'|'loader-version-required'|'check-required';
export function mapInstallStatus(map:MapPackCandidate,target:{mcVersion:string;loader:Loader;loaderVersion:string|null}):MapInstallStatus{
 if(map.fullPackOnly)return 'full-pack';
 if(!mapMatchesTarget(map,target))return 'different-target';
 return target.loader!=='vanilla'&&!target.loaderVersion?.trim()?'loader-version-required':'check-required';
}
export function localMapSearch(query:string):MapPackCandidate[]{
 const q=query.trim().toLocaleLowerCase('ru');
 return AUTHOR_MAP_PACKS.filter(m=>!q||[m.title,m.description,m.mcVersion,m.loader].join(' ').toLocaleLowerCase('ru').includes(q)).map(m=>({...m,...WORLD_CATALOG_ARTWORK[m.projectId]}));
}

/** Sort only the current bounded result set. Do not invent dates or download counts. */
export const MAP_SORT_OPTIONS=[['listed','Порядок каталога'],['compatible','Подходящие сначала'],['title','Название (А–Я)'],['size-asc','Размер: от меньшего'],['size-desc','Размер: от большего']] as const;
export type MapSort=typeof MAP_SORT_OPTIONS[number][0];
export function sortMaps(maps:readonly MapPackCandidate[],target:{mcVersion:string;loader:Loader;loaderVersion:string|null},sort:MapSort):MapPackCandidate[]{
 const result=[...maps];
 if(sort==='listed')return result;
 const rank=(map:MapPackCandidate)=>mapInstallStatus(map,target)==='check-required'?0:mapMatchesTarget(map,target)?1:2;
 return result.sort((a,b)=>sort==='compatible'?rank(a)-rank(b):sort==='title'?a.title.localeCompare(b.title,'ru',{numeric:true,sensitivity:'base'}):sort==='size-asc'?a.size-b.size:b.size-a.size);
}
