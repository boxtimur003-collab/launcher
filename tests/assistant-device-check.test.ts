import {test} from 'node:test';
import assert from 'node:assert/strict';
import {MODEL_CATALOG,LOCAL_ASSISTANT_MANAGED_DOWNLOAD_READY,LOCAL_ASSISTANT_NATIVE_CLEANUP_READY,LOCAL_RAM_MUTATION_RELEASE_READY,selectModel,allowsModel} from '../src/shared/assistantModelCatalog';
const GiB=1024**3;
const good={totalBytes:8*GiB,freeBytes:4*GiB,freeDiskBytes:5*GiB,threads:8};
test('reports measured resources and only the validated Q3 recommendation',()=>{
 const r=selectModel(good,20);
 assert.deepEqual(r.device,{totalRamMiB:8192,freeRamMiB:4096,freeDiskMiB:5120,cpuThreads:8});
 assert.equal(r.recommended,'qwen-q3');assert.deepEqual(r.eligible,['qwen-q3']);
 assert.deepEqual(selectModel({...good,totalBytes:32*GiB,freeBytes:24*GiB},10).eligible,['qwen-q3']);
 assert.equal(LOCAL_ASSISTANT_MANAGED_DOWNLOAD_READY,false);assert.equal(LOCAL_ASSISTANT_NATIVE_CLEANUP_READY,false);assert.equal(LOCAL_RAM_MUTATION_RELEASE_READY,false);
});
test('keeps low-memory, low-disk and CPU guards and reports actual measurements',()=>{
 const memory=selectModel({...good,freeBytes:2*GiB},5);
 assert.equal(memory.recommended,null);assert.deepEqual(memory.eligible,[]);assert.equal(memory.device?.freeRamMiB,2048);
 assert.equal(selectModel({...good,freeDiskBytes:GiB},5).recommended,null);
 assert.equal(selectModel({...good,totalBytes:4*GiB-1},5).recommended,null);
 assert.equal(selectModel({...good,threads:1},5).recommended,null);
 assert.equal(selectModel(good,251).recommended,null);assert.equal(selectModel(good,-1).recommended,null);
 assert.equal(allowsModel({...good,freeBytes:3*GiB-1},MODEL_CATALOG[0]),false);
});
test('does not present malformed device measurements as known',()=>{
 assert.equal(selectModel({...good,totalBytes:NaN},5).device,null);
 assert.equal(selectModel({...good,freeBytes:9*GiB},5).device,null);
 assert.equal(selectModel({...good,threads:Infinity},5).device,null);
 assert.equal(selectModel({...good,freeBytes:0,freeDiskBytes:0},5).device?.freeRamMiB,0);
});
