import {test} from 'node:test';
import assert from 'node:assert/strict';
import {VpnTerminalScope} from '../src/main/vpn/terminalScope';
import {VpnLifecycleLab} from '../src/main/vpn/controller';
import {DEFAULT_ROUTING} from '../src/shared/vpnPlan';
const deferred=()=>{let resolve!:()=>void;const promise=new Promise<void>(r=>{resolve=r;});return {promise,resolve};};

test('terminal timeout leaves actual lease acquisition pending; late continuation cannot spawn',async()=>{
 const scope=new VpnTerminalScope(),acquire=deferred();let acquired=false,spawned=false;
 const result=scope.run(async signal=>{await acquire.promise;acquired=true;signal.throwIfAborted();spawned=true;return true;},5);
 await assert.rejects(result);assert(scope.signal.aborted);assert(scope.unsettled);assert.equal(acquired,false);
 acquire.resolve();await scope.settle();assert.equal(scope.unsettled,false);assert.equal(acquired,true);assert.equal(spawned,false);
 assert.throws(()=>scope.run(async()=>true,100));
});
test('second verification is a new pending operation of same terminal scope; cancel cannot launch',async()=>{
 const scope=new VpnTerminalScope(),late=deferred();let continued=false;
 assert.equal(await scope.run(async()=>1,100),1);assert.equal(scope.unsettled,false);
 const second=scope.run(async signal=>{await late.promise;signal.throwIfAborted();continued=true;return 2;},1000);
 await Promise.resolve();scope.cancel();await assert.rejects(second);assert(scope.unsettled);late.resolve();await scope.settle();assert.equal(continued,false);
});
test('startup scope with unresolved attestation blocks stop proof; only actual settle permits cleanup',async()=>{
 const scope=new VpnTerminalScope(),late=deferred();let cleaned=false;
 const lab=new VpnLifecycleLab({start(){
   let done!:()=>void;const exited=new Promise<void>(r=>{done=r;});
   const ready=scope.run(async signal=>{await late.promise;signal.throwIfAborted();},5).catch(async()=>{scope.cancel();await scope.settle();done();throw new Error('cancelled');});
   return {ready,exited,stop(){scope.cancel();},kill(){scope.cancel();},cleanup(){if(scope.unsettled)throw new Error('pending');cleaned=true;}};
 }},10);
 lab.enableForTest();assert.equal(await lab.connect({profile:{id:'a'.repeat(32),protocol:'VLESS'},routing:DEFAULT_ROUTING},async()=>true),false);
 assert.equal(lab.status(),'blocked');assert.equal(cleaned,false);assert(scope.unsettled);
 late.resolve();await scope.settle();assert.equal(await lab.stop(),true);assert.equal(cleaned,true);assert.equal(lab.status(),'idle');
});
test('runtime source uses same terminal scope for both verifies; provider cannot release pending acquisition',async()=>{
 const {readFile}=await import('node:fs/promises');const runtime=await readFile('src/main/vpn/windowsProxyRuntime.ts','utf8'),provider=await readFile('src/main/vpn/windowsProxyProvider.ts','utf8');
 assert.equal((runtime.match(/scope\.run\(signal=>verifyPinned\(proof,signal\),2000\)/g)??[]).length,2);
 assert(!runtime.includes('bounded(verifyPinned('));assert.equal((runtime.match(/spawnOwned\([^\n]+scope\.signal\)/g)??[]).length,2);assert(runtime.includes('if(scope.unsettled)throw bad();proof.releaseInstall()'));
 assert(provider.indexOf('this.verifying++')<provider.indexOf('await this.trust.resolveAndAttestProtectedHost(signal)'));
 assert(provider.indexOf('this.lease=attested')<provider.indexOf('this.start([\'verify\'])'));
 assert(provider.includes('if(this.verifying!==0||this.active.size)throw unavailable()'));assert(provider.includes('if(signal.aborted||this.verifying!==0||!this.eligible()'));
});
