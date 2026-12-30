import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FALLBACK_CATALOG_CATEGORIES,parseCatalogCategories,reconcileCatalogSelection,catalogSearchFacets,catalogVisibleHits,appendCatalogPage,resolveCatalogHashes,verifiedCatalogIds,settleCatalogScans } from '../src/shared/catalogFilters';
import type { ModrinthHit } from '../src/shared/types';
const mod={query:'sodium',kind:'mod' as const,mcVersion:'1.21.1',loader:'fabric' as const,offset:0};
const hit=(project_id:string):ModrinthHit=>({project_id,slug:project_id,title:project_id,description:'',author:'author',downloads:10,icon_url:null,categories:['optimization']});
test('official categories are scoped by project type, loader/version filters preserved and sort allowlisted',()=>{
 assert.ok(FALLBACK_CATALOG_CATEGORIES.some(c=>c.kind==='mod'&&c.name==='optimization'));
 assert.deepEqual(catalogSearchFacets({...mod,categories:['optimization','utility'],sort:'downloads'},FALLBACK_CATALOG_CATEGORIES),{
  facets:[['project_type:mod'],['versions:1.21.1'],['categories:fabric'],['categories:optimization','categories:utility']],sort:'downloads'
 });
 assert.deepEqual(catalogSearchFacets({...mod,loader:'quilt'},FALLBACK_CATALOG_CATEGORIES).facets[2],['categories:quilt','categories:fabric']);
 assert.deepEqual(catalogSearchFacets({...mod,kind:'resourcepack',categories:['realistic','64x','32x','audio']},FALLBACK_CATALOG_CATEGORIES).facets,[
  ['project_type:resourcepack'],['versions:1.21.1'],['categories:realistic'],['categories:64x','categories:32x'],['categories:audio']
 ]);
 assert.deepEqual(catalogSearchFacets({...mod,kind:'modpack',mcVersion:'',loader:'vanilla',categories:['quests']},FALLBACK_CATALOG_CATEGORIES).facets,[['project_type:modpack'],['categories:quests']]);
 assert.throws(()=>catalogSearchFacets({...mod,categories:['quests']},FALLBACK_CATALOG_CATEGORIES));
 assert.throws(()=>catalogSearchFacets({...mod,categories:['categories:fake']},FALLBACK_CATALOG_CATEGORIES));
 assert.throws(()=>catalogSearchFacets({...mod,sort:'arbitrary' as 'updated'},FALLBACK_CATALOG_CATEGORIES));
 assert.throws(()=>catalogSearchFacets({...mod,loader:'vanilla'},FALLBACK_CATALOG_CATEGORIES));
});
test('category API rejects foreign types, unknown unsafe names, loader duplication and remote markup',()=>{
 const parsed=parseCatalogCategories([
  {name:'optimization',project_type:'mod',header:'categories',icon:'<script>bad</script>'},
  {name:'optimization',project_type:'mod',header:'categories'}, {name:'fabric',project_type:'mod',header:'loaders'},
  {name:'foo:bar',project_type:'mod',header:'categories'}, {name:'server',project_type:'minecraft_java_server',header:'categories'},
  {name:'64x',project_type:'resourcepack',header:'resolutions'},
 ]);
 assert.deepEqual(parsed,[{name:'optimization',kind:'mod',group:'categories'},{name:'64x',kind:'resourcepack',group:'resolutions'}]);
});
test('installed hide only applies to current instance and kind, unknown or stale scans preserve results',()=>{
 const hits=[hit('AAAAAAAA'),hit('BBBBBBBB'),hit('CCCCCCCC')],status={instanceId:'one',kind:'mod' as const,ids:['AAAAAAAA'],unresolved:1};
 assert.deepEqual(catalogVisibleHits(hits,true,status,'one','mod').map(x=>x.project_id),['BBBBBBBB','CCCCCCCC']);
 assert.deepEqual(catalogVisibleHits(hits,true,status,'two','mod'),hits);
 assert.deepEqual(catalogVisibleHits(hits,true,status,'one','resourcepack'),hits);
 assert.deepEqual(catalogVisibleHits(hits,false,status,'one','mod'),hits);
 assert.deepEqual(catalogVisibleHits(hits,true,null,'one','mod'),hits);
});
test('pagination consumes raw provider rows, even duplicate or locally hidden hits',()=>{
 const first=appendCatalogPage([],[hit('AAAAAAAA'),hit('BBBBBBBB')],0,5);
 assert.equal(first.nextOffset,2);assert.equal(first.hasMore,true);
 const next=appendCatalogPage(first.hits,[hit('BBBBBBBB'),hit('CCCCCCCC')],first.nextOffset,5);
 assert.equal(next.nextOffset,4);assert.equal(next.hits.length,3);assert.equal(next.hasMore,true);
 const end=appendCatalogPage(next.hits,[hit('DDDDDDDD')],next.nextOffset,5);
 assert.equal(end.nextOffset,5);assert.equal(end.hasMore,false);
 assert.equal(appendCatalogPage(end.hits,[],5,6).hasMore,false);
});
test('exact hash cache never misidentifies replaced files; unresolved files remain visible on API failure',async()=>{
 const old='a'.repeat(40),fresh='b'.repeat(40),other='c'.repeat(40),cached={[old]:'AAAAAAAA',[other]:'CCCCCCCC'};
 assert.deepEqual(verifiedCatalogIds({...cached,'not-hash':'ZZZZZZZZ',[fresh]:'bad'}),cached);
 const result=await resolveCatalogHashes(new Map([[fresh,1],[other,2]]),cached,async requested=>{
  assert.deepEqual(requested,[fresh]);return {[fresh]:'BBBBBBBB',[old]:'AAAAAAAA'};
 });
 assert.deepEqual(result.ids,['CCCCCCCC','BBBBBBBB']);assert.equal(result.unresolved,0);assert.ok(!result.ids.includes('AAAAAAAA'));
 const offline=await resolveCatalogHashes(new Map([[fresh,1],[other,2]]),cached,async()=>{throw new Error('offline');});
 assert.deepEqual(offline.ids,['CCCCCCCC']);assert.equal(offline.unresolved,1);
});

test('late catalog metadata removes obsolete, hidden and wrong-kind draft selections before apply',()=>{
 const fallback=FALLBACK_CATALOG_CATEGORIES;
 const draft=reconcileCatalogSelection('mod',fallback,['optimization','utility','quests','optimization','invalid']);
 assert.deepEqual(draft,['optimization','utility']);
 // Official metadata refresh removes optimization while the user is still editing.
 const latest=fallback.filter(c=>!(c.kind==='mod'&&c.name==='optimization'));
 assert.throws(()=>catalogSearchFacets({...mod,categories:draft},latest));
 const visible=reconcileCatalogSelection('mod',latest,draft);
 assert.deepEqual(visible,['utility']);
 assert.deepEqual(catalogSearchFacets({...mod,categories:visible,sort:'updated'},latest),{
  facets:[['project_type:mod'],['versions:1.21.1'],['categories:fabric'],['categories:utility']],sort:'updated'
 });
 assert.deepEqual(reconcileCatalogSelection('mod',[],draft),[]);
 const many=Array.from({length:38},(_,i)=>({name:'tag'+i,kind:'mod' as const,group:'categories'}));
 assert.equal(reconcileCatalogSelection('mod',many,many.map(c=>c.name)).length,30);
});

function deferredScan<T>(){
 let resolve!:(value:T)=>void,reject!:(reason:Error)=>void;
 const promise=new Promise<T>((a,b)=>{resolve=a;reject=b;});
 return {promise,resolve,reject};
}
test('local mod list settles while online identification is pending',async()=>{
 const files=deferredScan<string[]>(),ids=deferredScan<string[]>(),received:string[]=[];
 const localReady=deferredScan<void>();
 const done=settleCatalogScans(()=>files.promise,()=>ids.promise,result=>{assert.deepEqual(result,{status:'fulfilled',value:['model.jar']});received.push('files');localReady.resolve();},result=>{assert.deepEqual(result,{status:'fulfilled',value:[]});received.push('ids');});
 files.resolve(['model.jar']);await localReady.promise;
 assert.deepEqual(received,['files']);
 ids.resolve([]);await done;assert.deepEqual(received,['files','ids']);
});
test('a rejected local read is not an empty list; online result can still finish first',async()=>{
 const files=deferredScan<string[]>(),ids=deferredScan<string[]>(),received:string[]=[];
 const onlineReady=deferredScan<void>(),error=new Error('read failed');
 const done=settleCatalogScans(()=>files.promise,()=>ids.promise,result=>{assert.deepEqual(result,{status:'rejected',reason:error});received.push('failed');},result=>{assert.deepEqual(result,{status:'fulfilled',value:['project']});received.push('ids');onlineReady.resolve();});
 ids.resolve(['project']);await onlineReady.promise;assert.deepEqual(received,['ids']);
 files.reject(error);await done;assert.deepEqual(received,['ids','failed']);
});
test('empty local folder remains a success when online lookup rejects, and no local read is made for other catalog kinds',async()=>{
 const error=new Error('network');const result:unknown[]=[];
 await settleCatalogScans(()=>Promise.resolve([]),()=>{throw error;},value=>result.push(value),value=>result.push(value));
 assert.ok(result.some(x=>JSON.stringify(x)===JSON.stringify({status:'fulfilled',value:[]})));
 assert.ok(result.some(x=>(x as PromiseRejectedResult).status==='rejected'&&(x as PromiseRejectedResult).reason===error));
 await settleCatalogScans(null,()=>Promise.resolve(['id']),()=>assert.fail('unexpected file scan'),value=>assert.deepEqual(value,{status:'fulfilled',value:['id']}));
});
