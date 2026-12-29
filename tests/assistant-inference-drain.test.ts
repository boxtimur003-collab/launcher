import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {AssistantInferenceDrain,AssistantCleanupFailure,ASSISTANT_DRAIN_FAILURE} from '../src/main/assistantInferenceDrain';
import {BuildAssistantSession} from '../src/main/buildAssistant';
import type {AssistantContext} from '../src/shared/buildAssistant';
import {LOCAL_MODEL_RUNTIME_RELEASE_READY,LOCAL_ASSISTANT_MANUAL_READONLY_READY,LOCAL_ASSISTANT_NATIVE_CLEANUP_READY,LOCAL_RAM_MUTATION_RELEASE_READY,LOCAL_ASSISTANT_MANAGED_DOWNLOAD_READY,MODEL_CATALOG} from '../src/shared/assistantModelCatalog';
const ctx:AssistantContext={build:{instanceId:'fixture',mcVersion:'1.21.1',loader:'fabric',loaderVersion:'0.17.2',ramMb:2048,nickname:'Player',options:{},installedSha1:[],occupiedFiles:[],running:false},hardware:{totalRamMb:16384,freeRamMb:12288,cpuThreads:8,gpuTier:'unknown',freeDiskMb:5000},candidates:[]};
const text='Установи ОЗУ до 4096 МБ',answer=JSON.stringify({version:1,actions:[{kind:'ram',mb:4096}]});
function deferred(){let resolve!:(s:string)=>void,reject!:(e:unknown)=>void;const promise=new Promise<string>((r,j)=>{resolve=r;reject=j;});return {promise,resolve,reject};}
const tick=()=>new Promise<void>(r=>setImmediate(r));
function setup(){const drain=new AssistantInferenceDrain(),session=new BuildAssistantSession(true,new Set(['ram']));session.visibility(true);let calls=0,stops=0;const work=deferred();const runner=drain.wrap({generate:()=>{calls++;return work.promise;},stop:()=>{stops++;}});return{drain,session,runner,work,counts:()=>({calls,stops})};}

test('actual RAM planner STOP rejects caller immediately, shared runner lease blocks second RAM/diagnosis until true cleanup settles',async()=>{
 const s=setup();const first=s.session.propose(text,ctx,s.runner);assert.equal(s.drain.pending,true);s.session.stop();await assert.rejects(first);assert.deepEqual(s.counts(),{calls:1,stops:1});
 assert.equal(s.drain.pending,true);await assert.rejects(s.session.propose(text,ctx,s.runner),/Предыдущая локальная модель/);assert.deepEqual(s.counts(),{calls:1,stops:1});
 const diag=s.drain.wrap({generate:async()=>{throw Error('must not start diagnostics while prior inference drains');},stop:()=>undefined});await assert.rejects(diag.generate('safe fixture',new AbortController().signal),/Предыдущая локальная модель/);
 s.work.resolve(answer);await tick();assert.equal(s.drain.pending,false);assert.equal(s.drain.failed,false);
 const second=s.drain.wrap({generate:async()=>answer,stop:()=>undefined});assert.deepEqual((await s.session.propose(text,ctx,second))?.plan.actions,[{kind:'ram',mb:4096}]);assert.equal(s.drain.pending,false);s.session.shutdown();
});
test('actual 60-second planner timeout invalidates result immediately but does not release native cleanup lease',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});const s=setup();const result=s.session.propose(text,ctx,s.runner);assert.equal(s.drain.pending,true);
 const rejected=assert.rejects(result);t.mock.timers.tick(60_000);await rejected;assert.deepEqual(s.counts(),{calls:1,stops:1});assert.equal(s.drain.pending,true);await assert.rejects(s.session.propose(text,ctx,s.runner),/Предыдущая локальная модель/);
 s.work.resolve(answer);await tick();assert.equal(s.drain.pending,false);s.session.shutdown();
});
test('late cleanup failure after cancel latches both model routes closed; ordinary baseline still safe',async()=>{
 const s=setup();const first=s.session.propose(text,ctx,s.runner);s.session.stop();await assert.rejects(first);assert.equal(s.drain.pending,true);
 s.work.reject(new AssistantCleanupFailure());await tick();assert.equal(s.drain.pending,false);assert.equal(s.drain.failed,true);assert.throws(()=>s.drain.assertReady(),e=>e instanceof AssistantCleanupFailure&&e.message===ASSISTANT_DRAIN_FAILURE);
 const next=s.drain.wrap({generate:async()=>{throw Error('must not run');},stop:()=>undefined});await assert.rejects(s.session.propose(text,ctx,next),AssistantCleanupFailure);await assert.rejects(next.generate('diagnosis',new AbortController().signal),AssistantCleanupFailure);assert.ok(s.session.deterministic(ctx));s.session.shutdown();
});
test('synchronous native stop failure also latches before late runner settlement; normal inference failure permits later retry',async()=>{
 const d=new AssistantInferenceDrain(),pending=deferred();const w=d.wrap({generate:()=>pending.promise,stop:()=>{throw Error('native destroy uncertainty');}});const first=w.generate('fixture',new AbortController().signal);w.stop();assert.equal(d.failed,true);assert.equal(d.pending,true);pending.resolve(answer);await first;await tick();assert.equal(d.pending,false);await assert.rejects(w.generate('retry',new AbortController().signal),AssistantCleanupFailure);
 const independent=new AssistantInferenceDrain();const broken=independent.wrap({generate:async()=>{throw Error('model rejected');},stop:()=>undefined});await assert.rejects(broken.generate('fixture',new AbortController().signal),/model rejected/);assert.equal(independent.pending,false);assert.equal(independent.failed,false);
 assert.equal(await independent.wrap({generate:async()=>answer,stop:()=>undefined}).generate('fixture',new AbortController().signal),answer);
});
test('only manual runtime flags on; native managed download remains blocked before dialog/network, exact Q3 separate',()=>{
 for(const gate of [LOCAL_MODEL_RUNTIME_RELEASE_READY,LOCAL_ASSISTANT_MANUAL_READONLY_READY])assert.equal(gate,true);
 for(const gate of [LOCAL_ASSISTANT_NATIVE_CLEANUP_READY,LOCAL_RAM_MUTATION_RELEASE_READY,LOCAL_ASSISTANT_MANAGED_DOWNLOAD_READY])assert.equal(gate,false);
 assert.equal(MODEL_CATALOG[0].size,432041824);assert.equal(MODEL_CATALOG[0].sha256,'590d2479d401db206fe12a4562294d2de6211e06338a6e34fbad64b32f1469d0');
 const host=readFileSync('src/main/localAssistant.ts','utf8'),ui=readFileSync('src/renderer/components/LocalAssistantDock.tsx','utf8'),runner=readFileSync('src/main/localAssistantRunner.ts','utf8');
 const download=host.slice(host.indexOf('async download('),host.indexOf('private accountEpoch='));assert.ok(download.indexOf('!LOCAL_ASSISTANT_MANAGED_DOWNLOAD_READY')>=0&&download.indexOf('!LOCAL_ASSISTANT_MANAGED_DOWNLOAD_READY')<download.indexOf('dialog.showMessageBox'));assert.ok(download.indexOf('dialog.showMessageBox')<download.indexOf('downloadCuratedModel('));
 const pick=host.slice(host.indexOf('async pick('),host.indexOf('clearModel()'));assert.doesNotMatch(pick,/LOCAL_ASSISTANT_MANAGED_DOWNLOAD_READY/);assert.match(pick,/openReadOnlyAssistantModel\(file,stat.size,expected/);
 assert.match(host,/private readonly inferenceDrain=new AssistantInferenceDrain/);assert.match(host,/busySetup\(\).*this.inferenceDrain.pending/);assert.match(host,/this.inferenceDrain.wrap\(new SandboxAssistantRunner/);assert.match(host,/this.inferenceRunner\('ram'\)/);assert.match(host,/this.inferenceRunner\('diagnosis'\)/);
 const invalidate=host.slice(host.indexOf('invalidateBoundary()'),host.indexOf('stop(cancelDownload'));assert.doesNotMatch(invalidate,/inferenceDrain\s*=/);
 assert.match(ui,/disabled=\{!state.managedDownloadReady/);assert.match(ui,/const DEFAULT_MODEL=MODEL_CATALOG\[0\];/);assert.match(ui,/api.pickModel\(DEFAULT_MODEL\.sha256\)/);const handoff=ui.slice(ui.indexOf('const openModelDownload='),ui.indexOf('const pickDefaultModel='));assert.match(handoff,/if\(!manualDownloadConfirm\|\|!state\.modelRuntimeReady\|\|state\.model\|\|workBlocked\)return/);assert.match(handoff,/openExternal\(modelUrl\(DEFAULT_MODEL\)\)/);assert.match(ui,/onClick=\{\(\)=>setManualDownloadConfirm\(true\)\}/);assert.match(ui,/Ожидаем завершения остановки и закрытия ресурсов предыдущей модели/);assert.match(runner,/streamClosed\)try\{if\(source\)await source\.close\(\);disposed=true/);assert.match(runner,/streamClosed=stream\.closed/);assert.match(runner,/if\(!disposed\|\|!boundaryClosed\)throw new AssistantCleanupFailure/);
});
