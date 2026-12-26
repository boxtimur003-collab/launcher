import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {AssistantAccountBoundary} from '../src/shared/assistantAccountBoundary';
import {supportsLocalAssistant,LOCAL_MODEL_RUNTIME_RELEASE_READY,LOCAL_ASSISTANT_MANUAL_READONLY_READY,LOCAL_ASSISTANT_NATIVE_CLEANUP_READY,LOCAL_ASSISTANT_MANAGED_DOWNLOAD_READY,LOCAL_RAM_MUTATION_RELEASE_READY} from '../src/shared/assistantModelCatalog';
const tick=()=>new Promise<void>(r=>setImmediate(r));
test('only packaged Windows x64 is eligible; only manual read-only runtime flags on',()=>{
 assert(supportsLocalAssistant('win32','x64',true));
 for(const [platform,arch,packaged] of [['win32','arm64',true],['win32','ia32',true],['win32','x64',false],['linux','x64',true],['darwin','x64',true],['android','arm64',true]] as const)assert.equal(supportsLocalAssistant(platform,arch,packaged),false);
 assert.equal(LOCAL_MODEL_RUNTIME_RELEASE_READY,true);assert.equal(LOCAL_ASSISTANT_MANUAL_READONLY_READY,true);
 for(const gate of [LOCAL_ASSISTANT_NATIVE_CLEANUP_READY,LOCAL_ASSISTANT_MANAGED_DOWNLOAD_READY,LOCAL_RAM_MUTATION_RELEASE_READY])assert.equal(gate,false);
 const host=readFileSync('src/main/localAssistant.ts','utf8');assert.match(host,/supportsLocalAssistant\(process.platform,process.arch,app.isPackaged\)/);assert.match(host,/modelRuntimeReady=supported\(\)&&/);assert.match(readFileSync('src/main/localAssistantRunner.ts','utf8'),/!supportsLocalAssistant\(process.platform,process.arch,app.isPackaged\)/);
});
test('pending account reset hides assistant immediately and succeeding reset restores only when every reset settled',async()=>{
 const b=new AssistantAccountBoundary(500),states:boolean[]=[];const remove=b.subscribe(()=>states.push(b.ready()));
 let first!:()=>void,second!:()=>void;
 const p=b.reset(()=>new Promise<void>(r=>{first=r;}));assert.equal(b.ready(),false);await tick();
 const q=b.reset(()=>new Promise<void>(r=>{second=r;}));await tick();second();await q;assert.equal(b.ready(),false,'stale previous reset still pending');
 first();await p;assert.equal(b.ready(),true);assert.deepEqual(states,[false,true]);remove();
});
test('timeout preserves ordinary continuation, blocks helper for lifetime; late old success cannot unhide',async()=>{
 const b=new AssistantAccountBoundary(25),states:boolean[]=[];b.subscribe(()=>states.push(b.ready()));
 let late!:()=>void;const start=Date.now();const p=b.reset(()=>new Promise<void>(r=>{late=r;}));
 assert.equal(b.ready(),false);await p;assert(Date.now()-start<500,'ordinary login must not wait forever');
 assert.equal(b.ready(),false);late();await tick();assert.equal(b.ready(),false);
 await b.reset(async()=>undefined);assert.equal(b.ready(),false);assert.deepEqual(states,[false]);
});
test('late reset rejection observed, synchronous/native failure never rejects ordinary logout and permanently blocks',async()=>{
 const b=new AssistantAccountBoundary(25);let rejectLate!:(e:Error)=>void;
 await b.reset(()=>new Promise<void>((_,r)=>{rejectLate=r;}));rejectLate(Error('native IPC failed later'));await tick();assert.equal(b.ready(),false);
 const c=new AssistantAccountBoundary();await c.reset(()=>{throw Error('native bridge rejected');});assert.equal(c.ready(),false);
 await c.reset(async()=>undefined);assert.equal(c.ready(),false);
});
test('a stale UI listener throwing cannot block optional reset or ordinary login',async()=>{const b=new AssistantAccountBoundary(100);b.subscribe(()=>{throw Error('disposed view');});let called=0;await b.reset(async()=>{called++;});assert.equal(called,1);assert.equal(b.ready(),true);});
test('account boundary production wiring is local only, pending readiness controls dock, login/out awaits bounded reset',()=>{
 const gate=readFileSync('src/renderer/social/Gate.tsx','utf8'),social=readFileSync('src/renderer/social/SocialProvider.tsx','utf8'),boundary=readFileSync('src/renderer/social/localAssistantAccountBoundary.ts','utf8'),app=readFileSync('src/renderer/App.tsx','utf8');
 assert.match(gate,/resetLocalAssistantAccount\(\).then\(proceed\)/);assert.match(social,/await resetLocalAssistantAccount\(\)/);
 assert.match(boundary,/await boundary.reset\(\(\)=>api.resetAccount\(\)\)/);assert.match(app,/assistantBoundaryReady&&S.status==='ready'&&S.uid&&<LocalAssistantDock/);
 assert.doesNotMatch(boundary,/signIn|signOut|firebase|fetch\(/);
});
