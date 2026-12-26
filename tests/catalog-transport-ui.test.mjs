import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {transformSync} from 'esbuild';
import ts from 'typescript';

const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
// Load actual pure helper module without bundling or application imports.
function loadCatalogHelpers(){
 const typesSource=read('src/shared/types.ts');
 const typesCode=ts.transpileModule(typesSource,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ESNext}}).outputText;
 const typesExports={};vm.runInNewContext(typesCode,{exports:typesExports,require:()=>({})});
 const helperSource=read('src/shared/catalogFilters.ts');
 const helperCode=ts.transpileModule(helperSource,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ESNext}}).outputText;
 const exports={};vm.runInNewContext(helperCode,{exports,require:()=>typesExports});
 return exports;
}
const H=loadCatalogHelpers(),latest=H.FALLBACK_CATALOG_CATEGORIES.filter(c=>!(c.kind==='mod'&&c.name==='optimization'));
const stale={categories:['optimization','utility','quests'],sort:'downloads'};
const plain=value=>JSON.parse(JSON.stringify(value));
function find(node,type){
 if(Array.isArray(node)){for(const child of node){const hit=find(child,type);if(hit)return hit;}return;}
 if(node&&typeof node==='object'){
  if(node.type===type)return node;
  return find(node.children,type);
 }
}
test('real CatalogFilters sort callback uses visible category selection, hide installed remains local',()=>{
 const source=read('src/renderer/components/CatalogFilters.tsx');
 const start=source.indexOf('const SORT_LABEL:');assert.ok(start>=0);
 const body=source.slice(start).replace('export function CatalogFilters','function CatalogFilters');
 const sort=Symbol('ThemedSelect'),hide=Symbol('SettingSwitch'),calls=[],toggles=[];
 const jsx=(type,props,...children)=>({type,props:props??{},children});
 const code=transformSync(body,{loader:'tsx',jsx:'transform',jsxFactory:'jsx',jsxFragment:'Fragment'}).code;
 const component=vm.runInNewContext(code+'; CatalogFilters;',{
  ...H,jsx,Fragment:Symbol('Fragment'),ThemedSelect:sort,SettingSwitch:hide,
  SlidersHorizontal:()=>null,ChevronDown:()=>null,X:()=>null,
  categoryLabel:x=>x,groupLabel:x=>x,createPortal:x=>x,
  useState:value=>[value,()=>{}],useRef:()=>({current:null}),useId:()=>':qa:',
  useEffect:()=>{},useLayoutEffect:()=>{}
 });
 const tree=component({kind:'mod',categories:latest,options:stale,hideInstalled:false,setHideInstalled:x=>toggles.push(x),apply:x=>calls.push(plain(x)),disabled:false});
 find(tree,sort).props.onChange('updated');
 assert.deepEqual(calls,[{categories:['utility'],sort:'updated'}]);
 find(tree,hide).props.onChange(true);
 assert.deepEqual(toggles,[true]);assert.equal(calls.length,1,'local installed filter must not submit a request');
});
test('real CatalogContent search and pagination transport sanitize latest metadata and never append changed facets',async()=>{
 const source=read('src/renderer/pages/Modrinth.tsx'),start=source.indexOf('  const search=useCallback'),end=source.indexOf('  const applyFilters=',start);
 assert.ok(start>=0&&end>start);
 const extract=source.slice(start,end),code=transformSync(extract,{loader:'ts'}).code;
 const calls=[],sets=[],old={project_id:'old'},fresh={project_id:'fresh'};
 const hitRef={current:[old]},activeSearch={current:{query:'old',options:stale}},searchSeq={current:0},categoriesRef={current:latest};
 const ctx={...H,hitRef,activeSearch,searchSeq,categoriesRef,inst:{mcVersion:'1.21.1',loader:'fabric'},kind:'mod',useCallback:fn=>fn,
  setLoading:()=>{},setError:e=>assert.equal(e,''),setHits:x=>sets.push(plain(x)),setTotal:()=>{},setNextOffset:()=>{},setHasMore:()=>{},
  window:{timor:{modrinth:{search:async params=>{calls.push(plain(params));return {hits:[fresh],total:40};}}}}
 };
 const search=vm.runInNewContext(code+'; search;',ctx);
 // "Load more" raced a category metadata reply. Reconciliation must start a
 // fresh page rather than mix previous facets; next ordinary append can use the
 // raw provider offset once the current facet set is valid.
 await search(20,true);
 assert.deepEqual(calls[0],{query:'old',mcVersion:'1.21.1',loader:'fabric',offset:0,kind:'mod',categories:['utility'],sort:'downloads'});
 assert.deepEqual(plain(hitRef.current),[fresh]);assert.deepEqual(sets[0],[]);
 await search(1,true);
 assert.equal(calls[1].offset,1);assert.deepEqual(calls[1].categories,['utility']);
 // Search form may still hold older options at the exact moment metadata updates.
 await search(0,false,{query:'typed again',options:stale});
 assert.equal(calls[2].query,'typed again');assert.deepEqual(calls[2].categories,['utility']);
 assert.match(source,/categoriesRef\.current=result;setCategories\(result\)/,'metadata ref updated before render or a new transport call');
});
