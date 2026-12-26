'use strict';
// Actual synthetic Auth+Firestore+RTDB loopback only. Admin is test seeding;
// the pair authority uses only existing caller-self proof ports.
const {test,after}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {generateKeyPairSync,sign,createHash}=require('node:crypto');
const {initializeApp,deleteApp}=require('firebase-admin/app');
const {getAuth}=require('firebase-admin/auth');
const {getFirestore}=require('firebase-admin/firestore');
const {getDatabase}=require('firebase-admin/database');
const {createDemoPrivateLedger}=require('../../functions/help-private-ledger-draft.cjs');
const {createDemoPrivatePairService,createProductionPrivatePairService,PRIVATE_HELP_PAIR_READY}=require('../../functions/help-private-pair-service-draft.cjs');
const {createDemoSelfVerifier}=require('../../functions/help-dual-self-proof-draft.cjs');
const {createDemoSelfRuleReads}=require('../../functions/help-self-rule-reads-draft.cjs');
const {canonical,command,registration}=require('../../functions/help-broker.cjs');
const PROJECT='demo-own-guidance-dual-self',AUTH='127.0.0.1:9199',FS='127.0.0.1:8099',DB='127.0.0.1:9039';
assert.equal(process.env.FIREBASE_AUTH_EMULATOR_HOST,AUTH);assert.equal(process.env.FIRESTORE_EMULATOR_HOST,FS);assert.equal(process.env.FIREBASE_DATABASE_EMULATOR_HOST,DB);
const app=initializeApp({projectId:PROJECT,databaseURL:'https://'+PROJECT+'-default-rtdb.firebaseio.com'}),admin=getAuth(app),fstore=getFirestore(app),db=getDatabase(app);
after(async()=>{db.goOffline();await fstore.terminate();await deleteApp(app);});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
let counter=0;
async function synthetic(uid){
 const email=uid+'@example.invalid',subject='google-'+uid;
 const imported=await admin.importUsers([{uid,email,emailVerified:true,providerData:[{uid:subject,providerId:'google.com',email}]}]);assert.equal(imported.failureCount,0);
 const r=await fetch('http://'+AUTH+'/identitytoolkit.googleapis.com/v1/accounts:signInWithIdp?key=fake-api-key',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({requestUri:'http://localhost',postBody:new URLSearchParams({providerId:'google.com',id_token:JSON.stringify({sub:subject,email,email_verified:true})}).toString(),returnSecureToken:true})});assert.equal(r.status,200);const j=await r.json();assert.equal(j.localId,uid);return{uid,subject,token:j.idToken};
}
function pair(){const {publicKey,privateKey}=generateKeyPairSync('ec',{namedCurve:'prime256v1'});return{key:publicKey.export({format:'jwk'}),privateKey};}
function signed(privateKey,message){return sign('sha256',Buffer.from(canonical(message)),{key:privateKey,dsaEncoding:'ieee-p1363'}).toString('base64url');}
async function fixture(t){
 const directory=fs.mkdtempSync(path.join(os.tmpdir(),'timor-help-ledger-demo-'));fs.chmodSync(directory,0o700);
 const store=createDemoPrivateLedger({directory,initialize:true});store.start();t.after(()=>{store.close();fs.rmSync(directory,{recursive:true,force:true});});
 const suffix=++counter,owner=await synthetic('pair-owner-'+suffix),host=await synthetic('pair-host-'+suffix),digest=createHash('sha256').update(owner.subject).digest('hex');
 const rules=createDemoSelfRuleReads({project:PROJECT,firestoreHost:FS,rtdbHost:DB});
 const chat=[owner.uid,host.uid].sort().join('_');
 await fstore.doc('friendships/'+chat).set({users:[owner.uid,host.uid].sort(),status:'accepted',from:host.uid});await fstore.doc('gate/main').set({on:false,pin:'pair-fixture'});await db.ref('gate').set({on:false,pin:'pair-fixture'});
 const verify=createDemoSelfVerifier({project:PROJECT,authEmulator:AUTH,verifySignedClaims:token=>admin.verifyIdToken(token,false),ownerPin:{uid:owner.uid,googleSubjectSha256:digest},...rules});
 // Prospective synthetic scope is only for the existing self-rule friendship
 // read before real request creation. It is not consent or a device claim.
 const prospective={request:'prospective',generation:'prospective',hostUid:host.uid,helperUid:owner.uid,hostDevice:'prospective-host',helperDevice:'prospective-helper',target:'launcher-window'};
 const actor=async(who,scope=prospective)=>{const a=await verify(who.token,scope,AbortSignal.timeout(3000));return{verified:true,uid:a.uid,role:a.role,authTime:a.authTime,googleSubjectSha256:a.role==='helper'?digest:null};};
 const rev=()=>store.snapshot().revision;
 async function enrollOrRegister(purpose,who,k){
  const first=await actor(who),c=store.issueChallenge(rev(),purpose,first,k.key).result;
  const message=purpose==='enroll'?['timor-help-private-enrollment/v1',first.uid,first.authTime,digest,c.challenge,c.nonce,k.key]:registration(first.uid,c.challenge,c.nonce,k.key);
  return store.consumeChallenge(rev(),purpose,await actor(who),{challenge:c.challenge,nonce:c.nonce,signature:signed(k.privateKey,message)}).result;
 }
 // Only fixture knows the synthetic expected owner pin. No production enrollment authority.
 await enrollOrRegister('enroll',owner,pair());
 async function register(who){const k=pair(),d=await enrollOrRegister('device',who,k);return {...d,...k,who,seq:0};}
 const h=await register(host),o=await register(owner);
 const data=(d,op,payload)=>{const seq=d.seq+1,at=Date.now();return{action:'command',op,device:d.device,generation:d.generation,seq,at,payload,signature:signed(d.privateKey,command(d.who.uid,d.device,d.generation,seq,at,op,payload))};};
 async function send(d,op,payload,scope=prospective){const a=await actor(d.who,scope),x=data(d,op,payload),r=store.command(rev(),a,x).result;d.seq++;return r;}
 const requested=await send(h,'request',{ownerUid:owner.uid});const scope=requested.scope,p={request:scope.request,generation:scope.generation};
 await send(o,'accept',p,scope);await send(h,'consent',p,scope);
 const timings=[];let postHook=null,checks=0;
 const service=createDemoPrivatePairService({project:PROJECT,store,verifySelf:async(token,s,signal)=>{const at=performance.now();const result=await verify(token,s,signal);timings.push(Math.round(performance.now()-at));checks++;if(postHook&&await postHook())return verify(token,s,signal);return result;}});
 const offer=(x=data(o,'action',{...p,tile:'java',operation:'highlight'}))=>service.offer(scope,owner.token,x);
 const join=()=>service.join(scope,host.token,data(h,'heartbeat',{...p,surface:{selected:null,marker:null}}));
 async function until(f){for(let i=0;i<100;i++){if(f())return;await wait(5);}throw Error('fixture wait');}
 return{store,owner,host,h,o,scope,p,service,offer,join,until,timings,checks:()=>checks,setPostHook:f=>postHook=f,data,send,actor,rev,open:()=>{const s=createDemoPrivateLedger({directory});t.after(()=>s.close());return s;}};
}
test('real self Auth/rules, durable signed request/accept/consent, one-use hint and exact STOP',async t=>{
 assert.equal(PRIVATE_HELP_PAIR_READY,false);assert.throws(createProductionPrivatePairService);
 const f=await fixture(t),old=f.data(f.o,'action',{...f.p,tile:'java',operation:'highlight'}),offer=f.offer(old);await f.until(()=>f.service.waiting(f.scope));
 const [owner,host]=await Promise.all([offer,f.join()]);f.o.seq++;f.h.seq++;
 assert.equal(owner.phase,'active');assert.equal(Object.hasOwn(owner,'action'),false);assert.equal(host.action.tile,'java');assert.equal(host.action.operation,'highlight');assert.equal(host.action.expiresAt-host.action.at,1000);assert.equal(host.action.sequence,1);assert.ok(f.checks()>=8);
 const state=f.store.snapshot().result;assert.equal(state.session.actionSeq,1);assert.equal(JSON.stringify(state).includes('highlight'),false);assert.equal(JSON.stringify(state).includes('java'),false);
 // exact repeated signed sequence is rejected before reserve; no second receipt
 await wait(250);await assert.rejects(f.service.offer(f.scope,f.owner.token,old));
 await f.service.stop(f.scope,f.host.token,f.data(f.h,'stop',f.p));assert.equal(f.store.readCurrent(f.scope),null);assert.equal(f.service.pendingCount(),0);
 await assert.rejects(f.offer());console.log(JSON.stringify({scenario:'private-pair-positive',timingsMs:f.timings}));
});
test('actual revoked owner after SQLite pair commit but before receipt yields neither hint, retires generation',async t=>{
 const f=await fixture(t);
 await wait(1100);await f.send(f.h,'heartbeat',f.p,f.scope);await f.send(f.o,'heartbeat',f.p,f.scope);
 const offered=f.offer();void offered.catch(()=>undefined);await f.until(()=>f.service.waiting(f.scope));
 // At first successful verification after durable CAS, actually revoke the
 // synthetic owner and force a further fresh check rather than return that
 // stale proof. This exercises the cross-store interval without TTL bypass.
 let revocation=null;f.setPostHook(async()=>{if(f.store.snapshot().result.session?.actionSeq===1){revocation??=admin.revokeRefreshTokens(f.owner.uid);await revocation;return true;}return false;});
 const result=await Promise.allSettled([offered,f.join()]);assert.ok(revocation);assert.ok(result.every(v=>v.status==='rejected'));await f.until(()=>f.store.readCurrent(f.scope)===null);assert.equal(f.service.pendingCount(),0);
});
test('actual rule deletion during pending pair and restart fencing prevent delivery',async t=>{
 const f=await fixture(t),offered=f.offer();void offered.catch(()=>undefined);await f.until(()=>f.service.waiting(f.scope));
 await db.ref('deletedAccounts/'+f.host.uid).set(false);await assert.rejects(f.join());await assert.rejects(offered);await f.until(()=>f.store.readCurrent(f.scope)===null);
 const b=f.open(),newBoot=b.start().result.boot;assert.ok(newBoot>1);assert.equal(b.readCurrent(f.scope),null);assert.throws(()=>f.store.snapshot());assert.deepEqual(b.snapshot().result.devices,{});
});
test('actual signed requester STOP while owner request is pending cancels before durable paired action',async t=>{
 const f=await fixture(t),offered=f.offer();void offered.catch(()=>undefined);await f.until(()=>f.service.waiting(f.scope));
 assert.equal(f.store.snapshot().result.session.actionSeq,0);
 await f.service.stop(f.scope,f.host.token,f.data(f.h,'stop',f.p));
 await assert.rejects(offered);await assert.rejects(f.join());assert.equal(f.store.readCurrent(f.scope),null);assert.equal(f.service.pendingCount(),0);
});
