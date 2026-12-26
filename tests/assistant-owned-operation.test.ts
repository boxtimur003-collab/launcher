import {test} from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {readFileSync} from 'node:fs';
import {awaitAssistantOwnedOperation,awaitAssistantCleanupStep,AssistantCleanupTimeout,ASSISTANT_NATIVE_DISPOSAL_DEADLINE_MS,type AssistantOwnedBoundary} from '../src/main/assistantOwnedOperation';
function fixture(){
 const e=new EventEmitter();let closed=false;
 const boundary:AssistantOwnedBoundary={dead:()=>closed,subscribe:fn=>{e.on('closed',fn);return()=>{e.off('closed',fn);};}};
 return {boundary,close:()=>{closed=true;e.emit('closed');},listeners:()=>e.listenerCount('closed')};
}
const tick=()=>new Promise<void>(r=>setImmediate(r));
const bounded=async(p:Promise<unknown>)=>{let timer:ReturnType<typeof setTimeout>|undefined;try{return await Promise.race([p,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('hung fixture')),500);})]);}finally{clearTimeout(timer);}};
test('actual owned operation: abort settles a never-settling renderer promise; late reject observed',async()=>{
 const f=fixture(),ctrl=new AbortController();let reject!: (e:Error)=>void;
 const p=awaitAssistantOwnedOperation(ctrl.signal,f.boundary,()=>new Promise<string>((_,r)=>{reject=r;}));await tick();
 ctrl.abort();await assert.rejects(bounded(p),/ИИ остановлен/);assert.equal(f.listeners(),0);
 reject(Error('late renderer IPC rejection'));await tick();
});
test('owned close without external abort settles and discards late success',async()=>{
 const f=fixture(),ctrl=new AbortController();let resolve!:(s:string)=>void;
 const p=awaitAssistantOwnedOperation(ctrl.signal,f.boundary,()=>new Promise<string>(r=>{resolve=r;}));await tick();
 f.close();await assert.rejects(bounded(p),/ИИ остановлен/);resolve('late');await tick();assert.equal(f.listeners(),0);
});
test('pre-aborted, pre-closed, and abort between subscribe/start never execute renderer',async()=>{
 let started=0;const start=async()=>{started++;return 'bad';};
 const f=fixture(),c=new AbortController();c.abort();await assert.rejects(awaitAssistantOwnedOperation(c.signal,f.boundary,start));assert.equal(started,0);
 const g=fixture();g.close();await assert.rejects(awaitAssistantOwnedOperation(new AbortController().signal,g.boundary,start));assert.equal(started,0);
 const h=fixture(),d=new AbortController();const p=awaitAssistantOwnedOperation(d.signal,h.boundary,start);d.abort();await assert.rejects(p);assert.equal(started,0);assert.equal(h.listeners(),0);
});
test('success/original failure and synchronous subscription close release all listeners',async()=>{
 const f=fixture(),c=new AbortController();assert.equal(await awaitAssistantOwnedOperation(c.signal,f.boundary,async()=>42),42);assert.equal(f.listeners(),0);
 const g=fixture();await assert.rejects(awaitAssistantOwnedOperation(c.signal,g.boundary,async()=>{throw Error('real error');}),/real error/);assert.equal(g.listeners(),0);
 let removed=0;const b:AssistantOwnedBoundary={dead:()=>false,subscribe:fn=>{fn();return()=>{removed++;};}};
 await assert.rejects(awaitAssistantOwnedOperation(c.signal,b,async()=>assert.fail('never start')));assert.equal(removed,1);
});

test('cleanup deadline is explicit failure, never success, and late cleanup rejection is observed',async()=>{
 let reject!:(e:Error)=>void;
 const pending=awaitAssistantCleanupStep(()=>new Promise<void>((_,r)=>{reject=r;}),25);
 await assert.rejects(pending,AssistantCleanupTimeout);reject(Error('late cleanup error'));await tick();
 assert.equal(await awaitAssistantCleanupStep(async()=>42,100),42);
 await assert.rejects(awaitAssistantCleanupStep(async()=>{throw Error('cleanup failed');},100),/cleanup failed/);
});


test('native disposal alone permits cold helper startup beyond four seconds, stays bounded and never treats timeout as success',async t=>{
 assert.equal(ASSISTANT_NATIVE_DISPOSAL_DEADLINE_MS,35_000);
 const native=readFileSync('src/main/assistantCleanupNative.ts','utf8'),runner=readFileSync('src/main/localAssistantRunner.ts','utf8');
 assert.match(native,/timeout:30_000/);assert.doesNotMatch(runner,/temp\.dispose|ASSISTANT_NATIVE_DISPOSAL_DEADLINE_MS/);assert.match(runner,/streamClosed\)try\{if\(source\)await source\.close\(\);disposed=true/);const readonlySource=readFileSync('src/main/assistantReadOnlyModel.ts','utf8');assert.match(readonlySource,/awaitAssistantCleanupStep\(\(\)=>handle\.close\(\)\)/);
 assert.match(runner,/awaitAssistantCleanupStep\(\(\)=>isolated!\.clearStorageData\(\)\)/);
 t.mock.timers.enable({apis:['setTimeout']});let settled=false;
 const slow=awaitAssistantCleanupStep(()=>new Promise<boolean>(resolve=>setTimeout(()=>resolve(true),5000)),ASSISTANT_NATIVE_DISPOSAL_DEADLINE_MS);
 void slow.then(()=>{settled=true;});await Promise.resolve();t.mock.timers.tick(4001);await Promise.resolve();assert.equal(settled,false);
 t.mock.timers.tick(999);assert.equal(await slow,true);
 let late!:(e:Error)=>void;const timed=awaitAssistantCleanupStep(()=>new Promise<boolean>((_,reject)=>{late=reject;}),ASSISTANT_NATIVE_DISPOSAL_DEADLINE_MS);const refused=assert.rejects(timed,AssistantCleanupTimeout);
 await Promise.resolve();t.mock.timers.tick(ASSISTANT_NATIVE_DISPOSAL_DEADLINE_MS);await refused;late(Error('late native failure'));await tick();
});
