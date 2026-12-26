/** QA-only generated runner: exact product source retained, one hard-off runtime
 * check replaced with an isolated packaged fixture assertion, synthetic stage/outcome
 * observer and explicit native cleanup injection into the owned staging call.
 * Never suppress product failures; the unmodified runner remains dormant. */
import {readFileSync,writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const base=path.join(root,'src/main');
const original=readFileSync(path.join(base,'localAssistantRunner.ts'),'utf8');
const header="import {assertQaInvocation,markQaRunnerStage,recordQaRunnerOutcome,recordQaStagedPath} from './qaGuard';\nimport {nativeAssistantCleanupFixture} from './assistantCleanupOps';\n";
const replacements=[
 ["const temp=await createAssistantTemp(dataDir,this.model.size);","const temp=await createAssistantTemp(dataDir,this.model.size,nativeAssistantCleanupFixture);"],
 ["  try{\n   if(signal.aborted||this.stopped)throw new Error('ИИ остановлен.');","  try{\n   recordQaStagedPath(temp.path);if(signal.aborted||this.stopped)throw new Error('ИИ остановлен.');"],
 ["  if(!LOCAL_MODEL_RUNTIME_RELEASE_READY||!LOCAL_ASSISTANT_NATIVE_CLEANUP_READY)throw new Error('Локальная модель пока проходит проверку Windows.');","  assertQaInvocation();markQaRunnerStage('qa-gate');"],
 ["   await awaitAssistantOwnedOperation(signal,boundary,()=>win.loadURL", "   markQaRunnerStage('window-load-start');await awaitAssistantOwnedOperation(signal,boundary,()=>win.loadURL"],
 ["   const result:unknown=await awaitAssistantOwnedOperation(signal,boundary,()=>contents.executeJavaScript", "   markQaRunnerStage('renderer-ipc-start');const result:unknown=await awaitAssistantOwnedOperation(signal,boundary,()=>contents.executeJavaScript"],
 ["   output=result;","   output=result;markQaRunnerStage('renderer-ipc-settled');"],
 ["  }catch(error){failed=true;failure=error;}","  }catch(error){failed=true;failure=error;markQaRunnerStage('renderer-work-rejected');}"],
 ["   try{this.stop();if(isolated)isolated.protocol.unhandle(LOCAL_AI_SCHEME);}","   markQaRunnerStage('cleanup-stop-unhandle');try{this.stop();if(isolated)isolated.protocol.unhandle(LOCAL_AI_SCHEME);}"],
 ["    const stream=openingModel?await awaitAssistantCleanupStep", "    markQaRunnerStage('cleanup-stream-opening');const stream=openingModel?await awaitAssistantCleanupStep"],
 ["     try{stream.destroy();await awaitAssistantCleanupStep", "     markQaRunnerStage('cleanup-stream-drain');try{stream.destroy();await awaitAssistantCleanupStep"],
 ["    if(!streamClosed)boundaryClosed=false;","    if(!streamClosed)boundaryClosed=false;markQaRunnerStage(streamClosed?'cleanup-stream-closed':'cleanup-stream-uncertain');"],
 ["   if(streamClosed)try{disposed=await awaitAssistantCleanupStep", "   markQaRunnerStage('cleanup-temp-dispose');if(streamClosed)try{disposed=await awaitAssistantCleanupStep"],
 ["   if(isolated)try{await awaitAssistantCleanupStep", "   markQaRunnerStage('cleanup-storage-clear');if(isolated)try{await awaitAssistantCleanupStep"],
 ["  if(!disposed||!boundaryClosed)throw new AssistantCleanupFailure();","  markQaRunnerStage('cleanup-classified');recordQaRunnerOutcome(output,failed,disposed,boundaryClosed);\n  if(!disposed||!boundaryClosed)throw new AssistantCleanupFailure();"],
];
let generated=original;
for(const [a,b] of replacements){assert.equal(generated.split(a).length,2,a);generated=generated.replace(a,b);}
let reverse=generated;
for(const [a,b] of [...replacements].reverse()){assert.equal(reverse.split(b).length,2,b);reverse=reverse.replace(b,a);}
assert.equal(reverse,original);
writeFileSync(path.join(base,'localAssistantRunner-qa.ts'),header+generated,{flag:'wx'});
console.log('QA-only runner generated: reversible synthetic-root gate, owned native cleanup injection and stage/outcome observations; product gate/failure behavior retained.');
