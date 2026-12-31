import test from 'node:test';
import assert from 'node:assert/strict';
import {deriveInstanceLoaderSelection as derive,type InstanceLoaderResult} from '../src/shared/instanceLoaderGuard';
const saved={loader:'forge' as const,mcVersion:'1.19.2',loaderVersion:'43.3.8'};
const list=(loader:InstanceLoaderResult['loader'],mc:string,versions:string[],selected=versions[0]??''):InstanceLoaderResult=>
 ({loader,mc,status:'ready',versions,selected,error:''});

test('instance editor never passes stale 1.19.2 Forge version into Fabric',()=>{
 const old=list('forge','1.19.2',['43.3.8']);
 const state=derive(saved,'fabric','1.19.2',old);
 assert.equal(state.loaderVersion,'');assert.equal(state.loaderValid,false);assert.equal(state.loadingLoader,true);
 const ready=derive(saved,'fabric','1.19.2',list('fabric','1.19.2',['0.16.14']));
 assert.equal(ready.loaderVersion,'0.16.14');assert.equal(ready.loaderValid,true);
});
test('loader list on a different Minecraft version is rejected even for same loader',()=>{
 const stale=list('fabric','1.19.2',['0.16.14']);
 const state=derive(saved,'fabric','1.20.1',stale);
 assert.equal(state.loaderValid,false);assert.deepEqual(state.loaderVersions,[]);
 assert.equal(derive(saved,'fabric','1.20.1',list('fabric','1.20.1',['0.17.3'],'other')).loaderValid,false);
});
test('loading, failed and empty metadata never enable changed pair',()=>{
 for(const status of ['loading','error','ready'] as const){
  const state=derive(saved,'fabric','1.19.2',{...list('fabric','1.19.2',[]),status});
  assert.equal(state.loaderValid,false, status);
 }
});
test('exact original stored loader remains editable offline, not another pair',()=>{
 const failed={...list('forge','1.19.2',[]),status:'error' as const};
 assert.equal(derive(saved,'forge','1.19.2',failed).loaderVersion,'43.3.8');
 assert.equal(derive(saved,'forge','1.19.2',failed).loaderValid,true);
 assert.equal(derive(saved,'forge','1.20.1',failed).loaderValid,false);
 assert.equal(derive(saved,'forge','1.19.2',list('forge','1.19.2',['43.4.0'],'43.3.8')).loaderValid,true);
});
test('Vanilla ignores stale mod-loader requests and needs no loader version',()=>{
 const state=derive(saved,'vanilla','1.19.2',list('forge','1.19.2',['43.3.8']));
 assert.equal(state.loaderVersion,'');assert.equal(state.loaderValid,true);assert.equal(state.loadingLoader,false);
});
