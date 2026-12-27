'use strict';
/* global console, process, require, setTimeout, clearTimeout, __dirname */
/* eslint @typescript-eslint/no-require-imports: "off" */
const assert=require('node:assert/strict'),{generateKeyPairSync,sign}=require('node:crypto'),{fork}=require('node:child_process'),path=require('node:path');
const root=process.argv[2],C=require(path.join(root,'vpn-provider-authority-v2-draft.cjs')),S=require(path.join(root,'vpn-session-worker-supervisor-draft.cjs'));
const key=generateKeyPairSync('ec',{namedCurve:'prime256v1'}),wrong=generateKeyPairSync('ec',{namedCurve:'prime256v1'}),id=x=>x.repeat(16);
const pause=x=>new Promise(r=>setTimeout(r,x));let tests=0;const pass=x=>{console.log('PASS '+x);tests++;};
function fixture({ttl=5000,late=false,badCaps=false,wrongBirth=false,failedStop=false,badSig=false,expired=false}={}){
 const now=Date.now(),body={v:2,aud:'timor-launcher-vpn-provider',uid:'synthetic-worker',authTime:Math.floor(now/1000),authEpoch:id('aa'),session:id('ab'),nonce:id('ac'),deviceKeyId:C.deviceId(key.publicKey),generation:id('ad'),sequence:1,authorityRevision:7,authorityGeneration:id('ae'),grantRevision:9,grantGeneration:id('af'),providerId:'xray-26.12.22',profileId:id('b1'),profileRevision:4,keyId:id('b2'),issuedAt:now,expiresAt:expired?now-1:now+ttl,gateOpen:true,vpnAllowed:true};
 const packet={body,signature:sign('sha256',C.receiptBytes(body),{key:(badSig?wrong:key).privateKey,dsaEncoding:'ieee-p1363'}).toString('base64url')};
 let reserved=false,revoked=false,scopeChanged=false,starts=0,stops=0,child=null,hangCurrent=false;const handle=Object.freeze({});
 let release,lateGate=new Promise(r=>{release=r;});
 const authority={reserve:async h=>{if(h!==handle||reserved)throw Error('denied');reserved=true;return packet;},readCommitted:async()=>{if(hangCurrent)return new Promise(()=>{});return {subjectDeleted:false,account:{uid:body.uid,enabled:true,keyId:body.keyId,generation:body.generation,authorityRevision:7,authorityGeneration:body.authorityGeneration},control:{v:1,revision:2,generation:id('c1'),phase:'ready',updatedAt:now},authority:{v:1,uid:body.uid,revision:7,generation:body.authorityGeneration,gateRevision:2,gateGeneration:id('c1'),gateOpen:true,vpnAllowed:true,capabilityRevision:3,capabilityGeneration:id('c2'),capabilityUpdatedAt:now},policy:{v:1,subjectUid:body.uid,revision:3,generation:id('c2'),updatedAt:now,allowed:{voice:true,camera:true,screen:true,vpn:true}},mirror:{capabilityRevision:3,capabilityGeneration:id('c2'),capabilityUpdatedAt:now},providerApproval:{v:2,uid:body.uid,authorityRevision:7,authorityGeneration:body.authorityGeneration,grantRevision:scopeChanged?10:9,grantGeneration:body.grantGeneration,providerId:body.providerId,profileId:body.profileId,profileRevision:body.profileRevision,keyId:body.keyId,enabled:!revoked},profile:{profileId:body.profileId,profileRevision:body.profileRevision,keyId:body.keyId,tombstone:false},device:{v:2,uid:body.uid,authTime:body.authTime,authEpoch:body.authEpoch,session:body.session,deviceKeyId:body.deviceKeyId,generation:body.generation,sequence:body.sequence,revoked:false,publicKey:key.publicKey}};}};
 const workers={startOwned:async ({birth,lease,caps})=>{
  starts++;assert.equal(lease.uid,'synthetic-worker');assert.equal(caps.privateNetwork,true);assert.equal(caps.publicListener,false);assert.equal(caps.memoryBytes,192*1024*1024);
  if(late)await lateGate;
  // Actual own synthetic child. No listener, provider, shell or real data.
  const proc=fork(path.join(__dirname,'session-worker-child.cjs'),[],{stdio:['ignore','ignore','ignore','ipc']});child=proc;
  const exited=new Promise(r=>proc.once('exit',()=>r(true)));
  await new Promise((resolve,reject)=>{const t=setTimeout(()=>reject(Error('child readiness')),1000);proc.once('message',m=>{clearTimeout(t);if(m==='ready')resolve();else reject(Error('bad child'));});proc.once('error',e=>{clearTimeout(t);reject(e);});});
  return {birth:wrongBirth?id('ff'):birth,enforcedCaps:badCaps?{}:caps,exited,proc};
 },stopOwned:async owned=>{
  stops++;assert.equal(owned.proc,child); // exact ChildProcess object, no unrelated PID
  if(child.exitCode===null&&child.signalCode===null)child.send('stop');
  await owned.exited;
  return {birth:owned.birth,exited:!failedStop};
 }};
 const supervisor=S.createSessionWorkerSupervisorDraft({authority,workers,pin:key.publicKey,pinSha256:C.deviceId(key.publicKey),pollMs:25,boundMs:100});
 return {supervisor,handle,release,counts:()=>[starts,stops],revokePolicy:()=>{revoked=true;},changeScope:()=>{scopeChanged=true;},hang:()=>{hangCurrent=true;},child:()=>child};
}
async function status(f,x){for(let i=0;i<100;i++){if(f.supervisor.status()===x)return;await pause(25);}throw Error('state '+f.supervisor.status());}
(async()=>{
 assert.equal(S.PRODUCTION_SESSION_WORKER_ENABLED,false);assert.throws(S.createProductionSessionWorkerSupervisor);pass('production gate denies');
 let f=fixture();assert.equal(await f.supervisor.start(f.handle),true);assert.equal(f.supervisor.status(),'running');assert.equal(await f.supervisor.start(f.handle),false);assert.equal(await f.supervisor.revoke(),true);assert.equal(f.supervisor.status(),'terminal');assert.deepEqual(f.counts(),[1,1]);assert.equal(await f.supervisor.start(f.handle),false);pass('single owned child lifecycle, revoke and no reuse');
 f=fixture({badSig:true});assert.equal(await f.supervisor.start(f.handle),false);assert.deepEqual(f.counts(),[0,0]);pass('wrong signed receipt denied before spawn');
 f=fixture({expired:true});assert.equal(await f.supervisor.start(f.handle),false);assert.deepEqual(f.counts(),[0,0]);pass('expired receipt denied before spawn');
 f=fixture();assert.equal(await f.supervisor.start({}),false);assert.deepEqual(f.counts(),[0,0]);pass('untrusted opaque handle denied');
 f=fixture();assert.equal(await f.supervisor.start(f.handle),true);f.revokePolicy();await status(f,'terminal');assert.deepEqual(f.counts(),[1,1]);pass('current authority revoke terminates owned worker');
 f=fixture();assert.equal(await f.supervisor.start(f.handle),true);f.changeScope();await status(f,'terminal');assert.deepEqual(f.counts(),[1,1]);pass('changed grant revision terminates worker');
 f=fixture();assert.equal(await f.supervisor.start(f.handle),true);f.hang();await status(f,'terminal');assert.deepEqual(f.counts(),[1,1]);pass('authority recheck timeout fails closed');
 f=fixture({ttl:500});assert.equal(await f.supervisor.start(f.handle),true);await status(f,'terminal');assert.deepEqual(f.counts(),[1,1]);pass('monotonic lease expiry stops owned worker');
 f=fixture({late:true});const starting=f.supervisor.start(f.handle);while(f.counts()[0]===0)await pause(10);const stopping=f.supervisor.revoke();f.release();assert.equal(await starting,false);assert.equal(await stopping,true);assert.deepEqual(f.counts(),[1,1]);pass('revoke during pending spawn cleans exact late worker before terminal');
 f=fixture({badCaps:true});assert.equal(await f.supervisor.start(f.handle),false);assert.equal(f.supervisor.status(),'fault');assert.deepEqual(f.counts(),[1,1]);pass('missing worker cap proof denies and cleans');
 f=fixture({wrongBirth:true});assert.equal(await f.supervisor.start(f.handle),false);assert.equal(f.supervisor.status(),'fault');assert.deepEqual(f.counts(),[1,0]);const owned=f.child();const ended=new Promise(r=>owned.once('exit',r));owned.send('stop');await ended;pass('mismatched birth never asks supervisor to stop unproven worker');
 f=fixture({late:true});const lateStart=f.supervisor.start(f.handle);while(f.counts()[0]===0)await pause(10);assert.equal(await lateStart,false);assert.equal(f.supervisor.status(),'fault');f.release();for(let i=0;i<80&&f.counts()[1]===0;i++)await pause(25);assert.deepEqual(f.counts(),[1,1]);pass('spawn timeout latches fault and cleans later exact owned birth');
 f=fixture({failedStop:true});assert.equal(await f.supervisor.start(f.handle),true);assert.equal(await f.supervisor.revoke(),false);assert.equal(f.supervisor.status(),'fault');assert.equal(await f.supervisor.start(f.handle),false);pass('unconfirmed stop permanently latches fault');
 f=fixture();assert.equal(await f.supervisor.start(f.handle),true);f.child().send('stop');await status(f,'terminal');pass('unexpected owned child exit invalidates lease');
 console.log('VPN_SESSION_WORKER_SUPERVISOR_SYNTHETIC_PASS '+tests);
})().catch(e=>{console.error(e);process.exitCode=1;});
