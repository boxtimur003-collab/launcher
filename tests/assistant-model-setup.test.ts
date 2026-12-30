import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import type {CleanupHandleOps} from '../src/main/updateCleanup';
import {removeCapturedAssistantFile} from '../src/main/assistantTemp';
import {MODEL_CATALOG,MODEL_CAP,MODEL_REVISION,allowsModel,selectModel,findCuratedModel,isManagedModelReady,modelUrl,type CuratedModel,type ModelBudget} from '../src/shared/assistantModelCatalog';
import {basicAssistantReply} from '../src/shared/assistantBasic';
import {calibrateModel,downloadCuratedModel,responseOffset,safeModelRedirect,readModelPreference,saveModelPreference,removeOtherCurated,type ModelFetch} from '../src/main/assistantModelSetup';
const GiB=1024**3,good:ModelBudget={totalBytes:16*GiB,freeBytes:10*GiB,freeDiskBytes:10*GiB,threads:8};
const ctrl=()=>new AbortController();
const synthetic=Buffer.from('GGUFtest-model-only-12345');
// Synthetic byte fixture only; production IPC accepts only official catalog IDs.
const fake={...MODEL_CATALOG[0],file:'synthetic-fixture.gguf',size:synthetic.length,sha256:createHash('sha256').update(synthetic).digest('hex')} as unknown as CuratedModel;
const cleanup:CleanupHandleOps={async inspect(paths){return Promise.all(paths.map(async p=>({path:p,size:(await fs.stat(p)).size,fingerprint:'fixture'})));},async remove(files){for(const f of files)await fs.unlink(f.path);return files.map(()=>true);}};
const inTmp=async(fn:(root:string)=>Promise<void>)=>{const root=await fs.mkdtemp(path.join(os.tmpdir(),'assistant-test-'));try{await fn(root)}finally{await fs.rm(root,{force:true,recursive:true})}};
test('catalog is pinned official, capped, and selects eligible conservative resource tiers',()=>{
 for(const m of MODEL_CATALOG){assert.ok(m.size<=MODEL_CAP&&/^[a-f0-9]{64}$/.test(m.sha256));assert.ok(modelUrl(m).includes(MODEL_REVISION));assert.equal(findCuratedModel(m.id),m);}
 assert.equal(findCuratedModel('https://evil.test'),undefined);assert.equal(selectModel(good,20).recommended,'qwen-q3');assert.deepEqual(selectModel(good,20).eligible,['qwen-q3']);assert.equal(selectModel({...good,freeBytes:5*GiB},50).recommended,'qwen-q3');assert.equal(isManagedModelReady('qwen-q3'),true);assert.equal(isManagedModelReady('qwen-q4'),false);assert.equal(isManagedModelReady('qwen-q6'),false);assert.equal(selectModel({...good,freeBytes:3.2*GiB,threads:2},90).recommended,'qwen-q3');
 assert.equal(selectModel({...good,freeBytes:2*GiB},5).recommended,null);assert.equal(selectModel({...good,freeDiskBytes:GiB},5).recommended,null);assert.equal(selectModel(good,251).recommended,null);assert.equal(selectModel(good,NaN).recommended,null);assert.equal(allowsModel(good,{size:MODEL_CAP+1}),false);
});
test('bounded synthetic calibration is cancellable and only returns coarse result, no fingerprint',async()=>{
 const a=ctrl();a.abort();await assert.rejects(calibrateModel(()=>good,a.signal));const v=await calibrateModel(()=>({...good,freeBytes:1*GiB}),ctrl().signal);assert.equal(v.tier,'rules');assert.deepEqual(Object.keys(v).sort(),['device','eligible','reason','recommended','tier']);
 const active=ctrl(),p=calibrateModel(()=>good,active.signal);active.abort();await assert.rejects(p);
});
test('built-in helper is honest rule-based greetings and route help, no arbitrary execution',()=>{
 assert.match(basicAssistantReply('привет!'),/без модели/);assert.match(basicAssistantReply('Привет, как выбрать модель?'),/подтверждения/);assert.match(basicAssistantReply('Здравствуйте! сколько ОЗУ?'),/Быстрый анализ ОЗУ/);assert.match(basicAssistantReply('приветствие'),/простым правилам/);assert.match(basicAssistantReply('как остановить анализ?'),/Стоп/);assert.match(basicAssistantReply('пока'),/До встречи/);assert.match(basicAssistantReply('скачать модель'),/подтверждения/);assert.match(basicAssistantReply('удали мои миры'),/просто|правилам/);assert.match(basicAssistantReply('сколько ОЗУ?'),/вручную/);assert.match(basicAssistantReply('что ты умеешь?'),/не для свободного чата/);assert.doesNotMatch(basicAssistantReply('что ты умеешь?'),/модель пока проходит/);assert.match(basicAssistantReply('скачать модель'),/Копировать официальную ссылку|скопировать официальную ссылку/);
});
test('fixed HTTPS delivery origins and exact range, reject unsupported redirects/lengths',()=>{
 assert.equal(safeModelRedirect(modelUrl(MODEL_CATALOG[0]),'https://us.aws.cdn.hf.co/weights?sig=example'),'https://us.aws.cdn.hf.co/weights?sig=example');
 for(const target of ['http://us.aws.cdn.hf.co/a','https://evil.test/x','https://us.aws.cdn.hf.co.evil.test/x','https://user:pass@us.aws.cdn.hf.co/a','https://us.aws.cdn.hf.co:9443/a','https://127.0.0.1/x'])assert.throws(()=>safeModelRedirect(modelUrl(MODEL_CATALOG[0]),target));
 assert.equal(responseOffset(206,'bytes 4-9/10','6',4,10),4);assert.equal(responseOffset(200,null,'10',4,10),0);assert.throws(()=>responseOffset(206,'bytes 3-9/10','7',4,10));assert.throws(()=>responseOffset(200,null,'9',4,10));
});
test('interrupted synthetic transfer resumes exact range, verifies digest and uses cached copy offline',()=>inTmp(async root=>{
 let calls=0;const split=7;const transport:ModelFetch=async(url,init)=>{calls++;assert.ok(url===modelUrl(fake));assert.equal(init.credentials,'omit');assert.equal(init.redirect,'manual');const h=init.headers as Record<string,string>;if(calls===1)return new Response(synthetic.subarray(0,split),{status:200,headers:{'content-length':String(synthetic.length)}});assert.equal(h.Range,`bytes=${split}-`);return new Response(synthetic.subarray(split),{status:206,headers:{'content-length':String(synthetic.length-split),'content-range':`bytes ${split}-${synthetic.length-1}/${synthetic.length}`}});};
 await assert.rejects(downloadCuratedModel(root,fake,()=>good,ctrl().signal,()=>undefined,transport,cleanup));assert.equal((await fs.stat(path.join(root,fake.file+'.part'))).size,split);
 const picked=await downloadCuratedModel(root,fake,()=>good,ctrl().signal,()=>undefined,transport,cleanup);assert.deepEqual(await fs.readFile(picked.path),synthetic);assert.equal(picked.digest,fake.sha256);assert.equal(calls,2);await downloadCuratedModel(root,fake,()=>good,ctrl().signal,()=>undefined,async()=>{throw Error('offline cache must not fetch')});
}));
test('wrong checksum removes only managed partial, low RAM and canceled download never request network',()=>inTmp(async root=>{
 const other=path.join(root,'unrelated.gguf');await fs.writeFile(other,'untouched');const wrong={...fake,sha256:'0'.repeat(64)} as unknown as CuratedModel;let requests=0;const transport:ModelFetch=async()=>{requests++;return new Response(synthetic,{status:200,headers:{'content-length':String(synthetic.length)}})};
 await assert.rejects(downloadCuratedModel(root,wrong,()=>good,ctrl().signal,()=>undefined,transport,cleanup),/Контрольная сумма/);assert.equal(await fs.readFile(other,'utf8'),'untouched');assert.equal((await fs.readdir(root)).includes(fake.file+'.part'),false);
 const a=ctrl();a.abort();await assert.rejects(downloadCuratedModel(root,fake,()=>good,a.signal,()=>undefined,transport,cleanup));await assert.rejects(downloadCuratedModel(root,fake,()=>({...good,freeBytes:GiB}),ctrl().signal,()=>undefined,transport,cleanup));assert.equal(requests,1);
}));
test('install preference contains only catalog choice and can be reset',()=>inTmp(async root=>{assert.equal(await readModelPreference(root),null);await saveModelPreference(root,'qwen-q4');assert.equal(await readModelPreference(root),null);await saveModelPreference(root,'qwen-q3');assert.deepEqual(JSON.parse(await fs.readFile(path.join(root,'selection.json'),'utf8')),{version:1,id:'qwen-q3'});assert.equal(await readModelPreference(root),'qwen-q3');await saveModelPreference(root,null);assert.equal(await readModelPreference(root),null);}));
test('canonical trusted parent alias accepted, managed cache itself must not be a link',()=>inTmp(async root=>{
 const trusted=path.join(root,'trusted');await fs.mkdir(trusted);const alias=path.join(root,'alias');
 const linkType=process.platform==='win32'?'junction':'dir';await fs.symlink(trusted,alias,linkType);
 const cache=path.join(alias,'models');await saveModelPreference(cache,'qwen-q3');assert.equal(await readModelPreference(cache),'qwen-q3');assert.equal(await readModelPreference(path.join(trusted,'models')),'qwen-q3');
 const forbidden=path.join(trusted,'linked-models');await fs.symlink(path.join(trusted,'models'),forbidden,linkType);await assert.rejects(saveModelPreference(forbidden,null),/Папка моделей/);assert.equal(await readModelPreference(cache),'qwen-q3');
}));
test('main native consent, background downloads separated from inference and account clearing, progress visible',()=>{
 const host=readFileSync('src/main/localAssistant.ts','utf8'),ui=readFileSync('src/renderer/components/LocalAssistantDock.tsx','utf8'),downloads=readFileSync('src/renderer/components/DownloadCenter.tsx','utf8');
 assert.match(host,/private enabled=false/);assert.match(host,/!isManagedModelReady\(m.id\)/);assert.match(ui,/MODEL_CATALOG\[0\]/);assert.match(ui,/checked.calibration\?\.recommended!==m.id/);assert.match(ui,/Q4\/Q6 и произвольные GGUF отключены/);assert.match(host,/dialog.showMessageBox/);assert.match(host,/choice.response!==1/);assert.match(host,/if\(!v\)this.stop\(false\)/);assert.match(host,/cancelDownload\|\|setup.kind!=='download'/);assert.match(host,/scope:'assistant'/);assert.match(ui,/api.suspend\(\)/);assert.match(downloads,/item.scope==='assistant'/);assert.match(host,/this.accountEpoch\+\+;this.enabled=false;this.stop\(\)/);assert.match(host,/assistantFailures.onBoundary\(\(\)=>h.invalidateBoundary\(\)\)/);
});


test('captured cache cleanup rejects replacement and never traverses a linked model directory',()=>inTmp(async root=>{
 const base=await fs.realpath(root),old=MODEL_CATALOG[1],other=path.join(base,old.file);await fs.writeFile(other,'old');let called=0,inspected=0;
 const swapped:CleanupHandleOps={async inspect(paths){inspected++;assert.deepEqual(paths,[other]);const original=await fs.stat(other);await fs.rename(other,other+'.original');await fs.writeFile(other,'new unrelated replacement');return [{path:other,size:original.size,fingerprint:'fixture'}];},async remove(){called++;return [true];}};
 await removeOtherCurated(root,MODEL_CATALOG[0],ctrl().signal,swapped);assert.equal(await fs.readFile(other,'utf8'),'old','disabled quantization is never removed');assert.equal(inspected,0);
 const rootId=await fs.lstat(base,{bigint:true}),oldStamp=await fs.lstat(other,{bigint:true});assert.equal(await removeCapturedAssistantFile(base,rootId,other,oldStamp,swapped),false);assert.equal(inspected,1,'canonical fixture actually reached the native inspection boundary and swapped');assert.equal(called,0);assert.equal(await fs.readFile(other,'utf8'),'new unrelated replacement');assert.equal(await fs.readFile(other+'.original','utf8'),'old');
 const alias=path.join(root,'alias');const outside=path.join(root,'outside');await fs.mkdir(outside);await fs.writeFile(path.join(outside,old.file),'keep');await fs.symlink(outside,alias,process.platform==='win32'?'junction':'dir');await assert.rejects(removeOtherCurated(alias,MODEL_CATALOG[0],ctrl().signal,cleanup),/Папка моделей/);assert.equal(await fs.readFile(path.join(outside,old.file),'utf8'),'keep');
}));
