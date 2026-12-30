import { LOADERS,type ContentKind,type Loader,type ModrinthHit } from './types';
/** Modrinth v2 /tag/category and /search documented facets; no fabricated categories. */
export interface CatalogCategory { name:string;kind:ContentKind;group:string }
export const CATALOG_SORTS=['relevance','downloads','follows','newest','updated'] as const;
export type CatalogSort=typeof CATALOG_SORTS[number];
export interface CatalogSearchOptions { categories:string[];sort:CatalogSort }
export interface CatalogSearchParams { query:string;mcVersion:string;loader:Loader;offset:number;kind?:ContentKind;categories?:string[];sort?:CatalogSort }
export interface CatalogInstalledStatus { instanceId:string;kind:Exclude<ContentKind,'modpack'>;ids:string[];unresolved:number }
const KINDS:ContentKind[]=['mod','modpack','resourcepack','shader'];
const NAME=/^[a-z0-9][a-z0-9+_-]{0,40}$/;
const GROUP=/^[a-z][a-z0-9 _-]{0,40}$/;
const ID=/^[A-Za-z0-9]{8}$/;
const obj=(x:unknown):x is Record<string,unknown>=>x!==null&&typeof x==='object'&&!Array.isArray(x);
/** Snapshot of official /v2/tag/category fetched 2026-12-24, without remote SVG markup. */
const FALLBACK_GROUPS:ReadonlyArray<readonly [ContentKind,string,string]>= [
 ['mod','categories','adventure cursed decoration economy equipment food game-mechanics library magic management minigame mobs optimization social storage technology transportation utility worldgen'],
 ['modpack','categories','adventure challenging combat kitchen-sink lightweight magic multiplayer optimization quests technology'],
 ['resourcepack','categories','combat cursed decoration modded realistic simplistic themed tweaks utility vanilla-like'],
 ['resourcepack','features','audio blocks core-shaders entities environment equipment fonts gui items locale models'],
 ['resourcepack','resolutions','128x 16x 256x 32x 48x 512x+ 64x 8x-'],
 ['shader','categories','cartoon cursed fantasy realistic semi-realistic vanilla-like'],
 ['shader','features','atmosphere bloom colored-lighting foliage path-tracing pbr reflections shadows'],
 ['shader','performance impact','high low medium potato screenshot'],
];
export const FALLBACK_CATALOG_CATEGORIES:CatalogCategory[]=FALLBACK_GROUPS.flatMap(([kind,group,names])=>names.split(' ').map(name=>({name,kind,group})));
export function parseCatalogCategories(raw:unknown):CatalogCategory[]{
 if(!Array.isArray(raw))return [];
 const seen=new Set<string>(),out:CatalogCategory[]=[];
 for(const a of raw.slice(0,500)){
  if(!obj(a)||typeof a.name!=='string'||!NAME.test(a.name)||typeof a.header!=='string'||!GROUP.test(a.header)||
   !KINDS.includes(a.project_type as ContentKind)||a.header==='loaders'||LOADERS.includes(a.name as Loader))continue;
  const key=a.project_type+':'+a.name;if(seen.has(key))continue;seen.add(key);
  out.push({name:a.name,group:a.header,kind:a.project_type as ContentKind});
 }
 return out;
}
export function catalogCategoriesFor(kind:ContentKind,categories:CatalogCategory[]):CatalogCategory[]{
 return categories.filter(c=>c.kind===kind);
}
export function catalogCategoryGroups(kind:ContentKind,categories:CatalogCategory[]):Map<string,CatalogCategory[]>{
 const groups=new Map<string,CatalogCategory[]>();
 for(const c of catalogCategoriesFor(kind,categories))groups.set(c.group,[...(groups.get(c.group)??[]),c]);
 return groups;
}
/** A category menu may be open while the official metadata replaces the
 * offline snapshot. Prune only obsolete/wrong-kind names; preserve order and
 * the server's 30-item limit. This does not relax backend validation. */
export function reconcileCatalogSelection(kind:ContentKind,categories:CatalogCategory[],names:readonly string[]):string[]{
 const allowed=new Set(catalogCategoriesFor(kind,categories).map(c=>c.name));
 return [...new Set(names.filter(name=>allowed.has(name)))].slice(0,30);
}
/** A metadata reply can invalidate filters between a rendered control and
 * the next request. Any changed facet set starts a fresh page; never append
 * results from a different catalog query to the previous result list. */
export function reconcileCatalogRequest(kind:ContentKind,categories:CatalogCategory[],criteria:{query:string;options:CatalogSearchOptions},offset:number,append:boolean){
 const selected=reconcileCatalogSelection(kind,categories,criteria.options.categories);
 const changed=selected.length!==criteria.options.categories.length||selected.some((name,index)=>name!==criteria.options.categories[index]);
 return {criteria:changed?{...criteria,options:{...criteria.options,categories:selected}}:criteria,offset:changed?0:offset,append:append&&!changed};
}
/** OR within a category group, AND between groups. Loader/version scopes remain independent. */
export function catalogSearchFacets(params:CatalogSearchParams,catalog:CatalogCategory[]):{facets:string[][];sort:CatalogSort}{
 const kind=params.kind??'mod';
 if(!KINDS.includes(kind)||typeof params.query!=='string'||params.query.length>200||!Number.isSafeInteger(params.offset)||params.offset<0||params.offset>100000||
 !LOADERS.includes(params.loader)||typeof params.mcVersion!=='string'||params.mcVersion.length>60||
 (kind!=='modpack'&&!/^[A-Za-z0-9_.-]{1,60}$/.test(params.mcVersion)))throw new Error('Некорректные параметры поиска.');
 if(kind==='mod'&&params.loader==='vanilla')throw new Error('Для Vanilla-инстанса моды недоступны.');
 const sort=params.sort??'relevance';if(!CATALOG_SORTS.includes(sort))throw new Error('Некорректная сортировка.');
 const selected=params.categories??[];
 if(!Array.isArray(selected)||selected.length>30||selected.some(c=>typeof c!=='string'||!NAME.test(c))||new Set(selected).size!==selected.length)throw new Error('Некорректные категории.');
 const allowed=new Map(catalogCategoriesFor(kind,catalog).map(c=>[c.name,c.group]));
 const groups=new Map<string,string[]>();
 for(const c of selected){const group=allowed.get(c);if(!group)throw new Error('Категория недоступна для этого типа контента.');groups.set(group,[...(groups.get(group)??[]),`categories:${c}`]);}
 const facets=[[`project_type:${kind}`]];
 if(kind!=='modpack')facets.push([`versions:${params.mcVersion}`]);
 if(kind==='mod')facets.push(params.loader==='quilt'?['categories:quilt','categories:fabric']:[`categories:${params.loader}`]);
 facets.push(...groups.values());return {facets,sort};
}
export function appendCatalogPage(previous:ModrinthHit[],received:ModrinthHit[],offset:number,total:number):{hits:ModrinthHit[];nextOffset:number;hasMore:boolean}{
 const known=new Map<string,ModrinthHit>();for(const hit of [...previous,...received])if(!known.has(hit.project_id))known.set(hit.project_id,hit);
 // Offset is remote rows consumed, never filtered/deduplicated hits.
 const nextOffset=offset+received.length;
 return {hits:[...known.values()],nextOffset,hasMore:received.length>0&&nextOffset<total};
}
/** A stale scan can never hide results for a different build or content type. */
export function catalogVisibleHits(hits:ModrinthHit[],hide:boolean,status:CatalogInstalledStatus|null,instanceId:string|null,kind:ContentKind):ModrinthHit[]{
 if(!hide||!status||status.instanceId!==instanceId||status.kind!==kind)return hits;
 const ids=new Set(status.ids.filter(id=>ID.test(id)));
 return hits.filter(h=>!ids.has(h.project_id));
}
export function verifiedCatalogIds(raw:unknown):Record<string,string>{
 if(!obj(raw))return {};
 return Object.fromEntries(Object.entries(raw).filter(([hash,id])=>/^[a-f0-9]{40}$/.test(hash)&&typeof id==='string'&&ID.test(id)).slice(0,3000)) as Record<string,string>;
}
/** Resolve only hashes of current files; cached entries from removed/replaced files never hide projects.
 * lookup is the official provider response, constrained to requested hashes. */
export async function resolveCatalogHashes(current:Map<string,number>,cached:Record<string,string>,lookup:(hashes:string[])=>Promise<unknown>):Promise<{ids:string[];unresolved:number;cache:Record<string,string>}>{
 const cache=verifiedCatalogIds(cached),ids=new Set<string>(),unknown:string[]=[];
 let unresolved=0;
 for(const [hash,count] of current){
   if(!/^[a-f0-9]{40}$/.test(hash)){unresolved+=count;continue;}
   if(cache[hash])ids.add(cache[hash]);else unknown.push(hash);
 }
 for(let i=0;i<unknown.length;i+=50){
   const batch=unknown.slice(i,i+50);
   try{
    const found=verifiedCatalogIds(await lookup(batch));
    for(const hash of batch){
     if(found[hash]){cache[hash]=found[hash];ids.add(found[hash]);}
     else unresolved+=current.get(hash)??0;
    }
   }catch{
    for(const hash of unknown.slice(i))unresolved+=current.get(hash)??0;break;
   }
 }
 return {ids:[...ids],unresolved,cache};
}

/** Deliver local-file and online-ID results independently, with rejection kept distinct
 * from a successful empty result. Caller owns the current instance/request guard. */
export async function settleCatalogScans<T,U>(readFiles:(()=>Promise<T>)|null,readIds:()=>Promise<U>,onFiles:(result:PromiseSettledResult<T>)=>void,onIds:(result:PromiseSettledResult<U>)=>void):Promise<void>{
 const settle=<V>(read:()=>Promise<V>,notify:(result:PromiseSettledResult<V>)=>void)=>Promise.resolve().then(read).then(
  value=>notify({status:'fulfilled',value}),reason=>notify({status:'rejected',reason}),
 );
 await Promise.all([readFiles?settle(readFiles,onFiles):Promise.resolve(),settle(readIds,onIds)]);
}
