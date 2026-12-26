/** Reversible QA-only gate + actual close observation, production system-volume guard unmodified.
 * Exact product source unchanged. No altered hash/chunk/identity/cancel or
 * failure semantics, no model writes or native helper. */
import {readFileSync,writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..'),base=path.join(root,'src/main');
function generate(name,header,replacements){
 const original=readFileSync(path.join(base,name+'.ts'),'utf8');let generated=original;
 for(const [a,b] of replacements){assert.equal(generated.split(a).length,2,a);generated=generated.replace(a,b);}
 let reverse=generated;for(const [a,b] of [...replacements].reverse()){assert.equal(reverse.split(b).length,2,b);reverse=reverse.replace(b,a);}assert.equal(reverse,original);
 writeFileSync(path.join(base,name+'-qa.ts'),header+generated,{flag:'wx'});
}
generate('assistantReadOnlyModel',"import {recordQaDescriptorOpened,recordQaDescriptorClosed,recordQaFullyServed} from './qaGuard';\n",[
 ["async function closeOwned(handle:FileHandle):Promise<void>{","async function closeOwned(handle:FileHandle):Promise<void>{\n const qaStart=Date.now();"],
 ["if(handle.fd!==-1)throw Error('Descriptor remains open');","if(handle.fd!==-1)throw Error('Descriptor remains open');recordQaDescriptorClosed(Date.now()-qaStart);"],
 ["const owned=handle=await fsp.open(file,constants.O_RDONLY|(constants.O_NOFOLLOW??0)|(constants.O_NONBLOCK??0));","const owned=handle=await fsp.open(file,constants.O_RDONLY|(constants.O_NOFOLLOW??0)|(constants.O_NONBLOCK??0));recordQaDescriptorOpened(file);"],
 ["stop(s);complete=true;","stop(s);complete=true;recordQaFullyServed();"],
]);
generate('localAssistantRunner',"import {assertQaInvocation,markQaRunnerStage,recordQaRunnerOutcome} from './qaGuard';\n",[
 ["from './assistantReadOnlyModel';","from './assistantReadOnlyModel-qa';"],
 ["  if(!LOCAL_MODEL_RUNTIME_RELEASE_READY||!LOCAL_ASSISTANT_MANUAL_READONLY_READY)throw new Error('Локальная модель пока проходит проверку Windows.');","  assertQaInvocation();markQaRunnerStage('qa-gate');"],
 ["   source=await openReadOnlyAssistantModel","   markQaRunnerStage('readonly-verify-start');source=await openReadOnlyAssistantModel"],
 ["   await awaitAssistantOwnedOperation(signal,boundary,()=>win.loadURL","   markQaRunnerStage('window-load-start');await awaitAssistantOwnedOperation(signal,boundary,()=>win.loadURL"],
 ["   const result:unknown=await awaitAssistantOwnedOperation(signal,boundary,()=>contents.executeJavaScript","   markQaRunnerStage('renderer-ipc-start');const result:unknown=await awaitAssistantOwnedOperation(signal,boundary,()=>contents.executeJavaScript"],
 ["   output=result;","   output=result;markQaRunnerStage('renderer-ipc-settled');"],
 ["  }catch(error){failed=true;failure=error;}","  }catch(error){failed=true;failure=error;markQaRunnerStage('renderer-work-rejected');}"],
 ["   try{this.stop();if(isolated)isolated.protocol.unhandle(LOCAL_AI_SCHEME);}","   markQaRunnerStage('cleanup-stop-unhandle');try{this.stop();if(isolated)isolated.protocol.unhandle(LOCAL_AI_SCHEME);}"],
 ["    const stream=openingModel?await awaitAssistantCleanupStep","    markQaRunnerStage('cleanup-stream-opening');const stream=openingModel?await awaitAssistantCleanupStep"],
 ["     try{stream.destroy();await awaitAssistantCleanupStep","     markQaRunnerStage('cleanup-stream-drain');try{stream.destroy();await awaitAssistantCleanupStep"],
 ["    if(!streamClosed)boundaryClosed=false;","    if(!streamClosed)boundaryClosed=false;markQaRunnerStage(streamClosed?'cleanup-stream-closed':'cleanup-stream-uncertain');"],
 ["   if(streamClosed)try{if(source)await source.close();disposed=true;}","   markQaRunnerStage('cleanup-readonly-close');if(streamClosed)try{if(source)await source.close();disposed=true;}"],
 ["   if(isolated)try{await awaitAssistantCleanupStep","   markQaRunnerStage('cleanup-storage-clear');if(isolated)try{await awaitAssistantCleanupStep"],
 ["  if(!disposed||!boundaryClosed)throw new AssistantCleanupFailure();","  markQaRunnerStage('cleanup-classified');recordQaRunnerOutcome(output,failed,disposed,boundaryClosed);\n  if(!disposed||!boundaryClosed)throw new AssistantCleanupFailure();"],
]);
console.log('Reversible read-only QA: actual same descriptor, exact chunk auth, close receipt, production system-volume guard unchanged; product gates unchanged.');

generate('localAssistant',"import {assertQaManualRuntime,qaPickModel} from './qaHostGuard';\n",[
 ["import {SandboxAssistantRunner,MODEL_MAX,type PickedModel} from './localAssistantRunner';","import {SandboxAssistantRunner,MODEL_MAX,type PickedModel} from './localAssistantRunner-qa';"],
 ["if(!LOCAL_MODEL_RUNTIME_RELEASE_READY||!LOCAL_ASSISTANT_MANUAL_READONLY_READY)throw new Error('Локальная модель пока проходит проверку Windows.');","assertQaManualRuntime();"],
 ["const modelRuntimeReady=LOCAL_MODEL_RUNTIME_RELEASE_READY&&LOCAL_ASSISTANT_MANUAL_READONLY_READY&&!this.inferenceDrain.failed;","assertQaManualRuntime();const modelRuntimeReady=!this.inferenceDrain.failed;"],
 ["const result=await dialog.showOpenDialog(win,{title:'Выберите точную официальную Qwen Q3',properties:['openFile'],filters:[{name:'GGUF',extensions:['gguf']}]});","const result=await qaPickModel(win);"],
]);
console.log('Reversible host QA: only runtime receipt, explicit armed picker response and same read-only runner; exact stock preload untouched.');
