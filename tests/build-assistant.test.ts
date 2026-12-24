import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { assistantPrompt,assistantRamLimit,assistantBugDraft,parseAssistantProposal,safeAssistantContext,suggestPerformance,type AssistantContext,type AssistantAction } from '../src/shared/buildAssistant';
import { BuildAssistantSession,verifyPinnedGguf,verifySelectedGguf,APPROVED_ASSISTANT_MODELS,type AssistantTransactionAdapter } from '../src/main/buildAssistant';
const fixture=():AssistantContext=>({
 build:{instanceId:'private-id',mcVersion:'26.4',loader:'fabric',loaderVersion:'0.17.2',ramMb:8192,nickname:'PrivateNick',options:{renderDistance:16,simulationDistance:10,maxFps:144,graphicsMode:'fancy',particles:'all'},installedSha1:[],occupiedFiles:[],running:false},
 hardware:{totalRamMb:8192,freeRamMb:6000,cpuThreads:4,gpuTier:'integrated',freeDiskMb:5000},
 candidates:[{id:'perf',projectId:'abc',versionId:'def',mcVersion:'26.4',loader:'fabric',folder:'mods',filename:'perf.jar',size:1024,sha1:'a'.repeat(40),sha512:'b'.repeat(128),noMissingDeps:true}],
});
const plan=(actions:unknown[])=>JSON.stringify({version:1,actions});
test('grounded assistant rejects command/path/nickname injection, over-limit or conflicting actions and unverified mods',()=>{
 const c=fixture();assert.ok(safeAssistantContext(c));assert.ok(assistantRamLimit(c.hardware)<c.hardware.totalRamMb);
 const valid=[{kind:'ram',mb:4096},{kind:'option',key:'renderDistance',value:8},{kind:'add',candidateId:'perf'}];
 assert.equal(parseAssistantProposal(plan(valid),c)?.actions.length,3);
 for(const a of [
  {kind:'command',value:'...'}, {kind:'option',key:'javaPath',value:'...'}, {kind:'nickname',value:'../bad'},
  {kind:'ram',mb:8192},{kind:'ram',mb:3000},{kind:'add',candidateId:'invented'},
  {kind:'add',candidateId:'perf',url:'https://example.test/file'},{kind:'option',key:'renderDistance',value:1000},
 ])assert.equal(parseAssistantProposal(plan([a]),c),null);
 assert.equal(parseAssistantProposal(plan([valid[0],valid[0]]),c),null);
 assert.equal(parseAssistantProposal(plan(valid),{...c,build:{...c.build,running:true}}),null);
 assert.equal(parseAssistantProposal(plan([valid[2]]),{...c,build:{...c.build,occupiedFiles:['mods/PERF.jar']}}),null);
 assert.equal(parseAssistantProposal(plan([valid[2]]),{...c,hardware:{...c.hardware,freeDiskMb:512}}),null);
 assert.equal(safeAssistantContext({...c,hardware:{...c.hardware,serial:'secret'}}),null);
 assert.equal(safeAssistantContext({...c,candidates:[{...c.candidates[0],mcVersion:'26.1'}]}),null);
});
test('prompt excludes private account/instance metadata; deterministic fallback and bug draft work offline',()=>{
 const c=fixture(),prompt=assistantPrompt('Помоги настроить FPS',c);
 assert.ok(prompt.includes('perf.jar'));assert.ok(!prompt.includes('private-id'));assert.ok(!prompt.includes('PrivateNick'));
 assert.throws(()=>assistantPrompt('x'.repeat(2001),c));
 const p=suggestPerformance(c);assert.ok(p);assert.ok(p.actions.some(a=>a.kind==='ram'));
 assert.ok(p.actions.every(a=>a.kind!=='add'));
 const draft=assistantBugDraft('performance','1.2.3','26.4');assert.ok(draft.includes('[заполнить]'));assert.ok(!draft.includes('PrivateNick'));
});
test('no work off Windows EXE, hidden or closed; STOP kills local runner and discards late outputs',async()=>{
 const c=fixture();const s=new BuildAssistantSession(false);s.visibility(true);assert.throws(()=>s.deterministic(c));
 const session=new BuildAssistantSession(true);
 assert.throws(()=>session.deterministic(c));session.visibility(true);
 let stopped=0,resolve!: (v:string)=>void;
 const worker={generate:()=>new Promise<string>(r=>{resolve=r;}),stop:()=>{stopped++;}};
 const promise=session.propose('ускорь',c,worker);
 session.visibility(false);
 await assert.rejects(promise);assert.equal(stopped,1);
 resolve(plan([{kind:'ram',mb:4096}]));
 session.visibility(true);assert.ok(session.deterministic(c));session.shutdown();
 assert.throws(()=>session.deterministic(c));
});
function mock(c:AssistantContext,fail=false) {
 let state:AssistantAction[]=[],rollbacks=0,commits=0,snapshots=0;
 const adapter:AssistantTransactionAdapter<AssistantAction[]> = {
  context:async()=>c,revalidate:async()=>undefined,snapshot:async()=>{snapshots++;return state.slice();},
  apply:async(a)=>{state.push(a);if(fail&&state.length>=2)throw new Error('injected failure');},
  commit:async()=>{commits++;},rollback:async(s)=>{rollbacks++;state=s.slice();},
 };
 return {adapter,stats:()=>({state,rollbacks,commits,snapshots})};
}
test('preview is immutable, one use, stale context rejected, failures rollback only applied transaction',async()=>{
 const c=fixture(),session=new BuildAssistantSession(true);session.visibility(true);
 const p=session.deterministic(c)!;p.plan.actions.length=0;const m=mock(c);
 await session.apply(p.token,m.adapter);assert.ok(m.stats().state.length);assert.equal(m.stats().commits,1);
 await assert.rejects(session.apply(p.token,m.adapter));
 const q=session.deterministic(c)!;const changed=mock({...c,build:{...c.build,ramMb:4096}});
 await assert.rejects(session.apply(q.token,changed.adapter));assert.equal(changed.stats().snapshots,0);
 const fail=mock(c,true),r=session.deterministic(c)!;
 await assert.rejects(session.apply(r.token,fail.adapter));assert.equal(fail.stats().rollbacks,1);assert.deepEqual(fail.stats().state,[]);
 const hidden=session.deterministic(c)!;session.visibility(false);await assert.rejects(session.apply(hidden.token,m.adapter));
});
test('STOP during transactional apply blocks new work until rollback, and does not commit',async()=>{
 const c=fixture(),session=new BuildAssistantSession(true);session.visibility(true);const p=session.deterministic(c)!;
 let wait!:()=>void,started!:()=>void;
 const entered=new Promise<void>(r=>{started=r;});const barrier=new Promise<void>(r=>{wait=r;});const m=mock(c);
 const apply=m.adapter.apply;
 m.adapter.apply=async(...args)=>{await apply(...args);started();await barrier;};
 const promise=session.apply(p.token,m.adapter);await entered;
 session.stop();assert.throws(()=>session.deterministic(c));wait();await assert.rejects(promise);
 assert.equal(m.stats().rollbacks,1);assert.equal(m.stats().commits,0);assert.deepEqual(m.stats().state,[]);
 assert.ok(session.deterministic(c));
});
test('model integrity verifier refuses tampering, links, wrong magic and cancelled download verification; no model pinned',async()=>{
 assert.equal(APPROVED_ASSISTANT_MODELS.length,0);
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'assistant-test-'));
 try{
  const file=path.join(root,'model.gguf'),bytes=Buffer.from('GGUFtest-model');
  const spec={id:'test',filename:'model.gguf',size:bytes.length,sha512:createHash('sha512').update(bytes).digest('hex')};
  await fs.writeFile(file,bytes);await verifyPinnedGguf(file,spec);
  await verifySelectedGguf(file,bytes.length,createHash('sha256').update(bytes).digest('hex'));
  await assert.rejects(verifySelectedGguf(file,bytes.length,'c'.repeat(64)));
  await assert.rejects(verifyPinnedGguf(file,{...spec,sha512:'a'.repeat(128)}));
  const link=path.join(root,'link.gguf');await fs.symlink(file,link);await assert.rejects(verifyPinnedGguf(link,spec));
  const stopped=new AbortController();stopped.abort();await assert.rejects(verifyPinnedGguf(file,spec,stopped.signal));
  bytes[0]=0;await fs.writeFile(file,bytes);await assert.rejects(verifyPinnedGguf(file,{...spec,sha512:createHash('sha512').update(bytes).digest('hex')}));
 }finally{await fs.rm(root,{force:true,recursive:true});}
});

test('native RAM-only planner refuses valid but unsupported actions and restricts prompt',async()=>{
 const c=fixture(),session=new BuildAssistantSession(true,new Set(['ram']));session.visibility(true);
 let prompt='';
 const rejected=await session.propose('suggest RAM',c,{generate:async p=>{prompt=p;return plan([{kind:'option',key:'renderDistance',value:8}])},stop:()=>{}});
 assert.equal(rejected,null);assert.ok(prompt.includes('ram(mb)'));assert.ok(!prompt.includes('nickname(value)'));assert.ok(!prompt.includes('option(key,value)'));assert.ok(!prompt.includes('installedCount'));assert.ok(!prompt.includes('perf.jar'));
 const allowed=await session.propose('suggest RAM',c,{generate:async()=>plan([{kind:'ram',mb:4096}]),stop:()=>{}});
 assert.deepEqual(allowed?.plan.actions,[{kind:'ram',mb:4096}]);
});
