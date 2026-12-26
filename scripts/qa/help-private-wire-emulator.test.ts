import {test,after,type TestContext} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {generateKeyPairSync,sign,createHash} from 'node:crypto';
import {initializeApp,deleteApp} from 'firebase-admin/app';
import {getAuth} from 'firebase-admin/auth';
import {getFirestore} from 'firebase-admin/firestore';
import {getDatabase} from 'firebase-admin/database';
import {GuidanceClient,type GuidanceLease} from '../../src/renderer/social/helpGuidance';
const {createDemoPrivateLedger}=require('../../functions/help-private-ledger-draft.cjs');
const {createDemoPrivateWire,createProductionPrivateWire,PRIVATE_HELP_WIRE_READY}=require('../../functions/help-private-wire-draft.cjs');
const {createDemoSelfVerifier}=require('../../functions/help-dual-self-proof-draft.cjs');
const {createDemoSelfRuleReads}=require('../../functions/help-self-rule-reads-draft.cjs');
const {canonical}=require('../../functions/help-broker.cjs');
const PROJECT='demo-own-guidance-dual-self',AUTH='127.0.0.1:9199',FS='127.0.0.1:8099',DB='127.0.0.1:9039';
assert.equal(process.env.FIREBASE_AUTH_EMULATOR_HOST,AUTH);assert.equal(process.env.FIRESTORE_EMULATOR_HOST,FS);assert.equal(process.env.FIREBASE_DATABASE_EMULATOR_HOST,DB);
const app=initializeApp({projectId:PROJECT,databaseURL:'https://'+PROJECT+'-default-rtdb.firebaseio.com'}),admin=getAuth(app),fstore=getFirestore(app),db=getDatabase(app);
after(async()=>{db.goOffline();await fstore.terminate();await deleteApp(app);});
const wait=(ms:number)=>new Promise(r=>setTimeout(r,ms));
let counter=0;
async function synthetic(uid:string){
 const email=uid+'@example.invalid',subject='google-'+uid;
 const imported=await admin.importUsers([{uid,email,emailVerified:true,providerData:[{uid:subject,providerId:'google.com',email}]}]);assert.equal(imported.failureCount,0);
 const r=await fetch('http://'+AUTH+'/identitytoolkit.googleapis.com/v1/accounts:signInWithIdp?key=fake-api-key',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({requestUri:'http://localhost',postBody:new URLSearchParams({providerId:'google.com',id_token:JSON.stringify({sub:subject,email,email_verified:true})}).toString(),returnSecureToken:true})});assert.equal(r.status,200);const j=await r.json();assert.equal(j.localId,uid);return{uid,subject,token:j.idToken as string};
}
const lease=(uid:string):GuidanceLease=>({current:()=>({uid,epoch:'fixture-'+uid}),subscribe:()=>()=>undefined});
async function fixture(t:TestContext){
 const directory=fs.mkdtempSync(path.join(os.tmpdir(),'timor-help-ledger-demo-'));fs.chmodSync(directory,0o700);
 const store=createDemoPrivateLedger({directory,initialize:true});store.start();t.after(()=>{store.close();fs.rmSync(directory,{recursive:true,force:true});});
 const suffix=++counter,owner=await synthetic('wire-owner-'+suffix),host=await synthetic('wire-host-'+suffix),digest=createHash('sha256').update(owner.subject).digest('hex');
 const rules=createDemoSelfRuleReads({project:PROJECT,firestoreHost:FS,rtdbHost:DB}),chat=[owner.uid,host.uid].sort().join('_');
 await fstore.doc('friendships/'+chat).set({users:[owner.uid,host.uid].sort(),status:'accepted',from:host.uid});await fstore.doc('gate/main').set({on:false,pin:'wire-fixture'});await db.ref('gate').set({on:false,pin:'wire-fixture'});
 const verify=createDemoSelfVerifier({project:PROJECT,authEmulator:AUTH,verifySignedClaims:(token:string)=>admin.verifyIdToken(token,false),ownerPin:{uid:owner.uid,googleSubjectSha256:digest},...rules});
 const prospective={request:'prospective',generation:'prospective',hostUid:host.uid,helperUid:owner.uid,hostDevice:'prospective-host',helperDevice:'prospective-helper',target:'launcher-window'};
 // Explicit synthetic owner enrollment; known demo subject is the fixture's
 // trust root, not an inferred real UID. Existing self Auth/rules checked
 // independently before challenge issue and before signed consumption.
 const ownerActor=async()=>{const p=await verify(owner.token,prospective,AbortSignal.timeout(3000));return {verified:true,uid:p.uid,role:p.role,authTime:p.authTime,googleSubjectSha256:digest};};
 const k=generateKeyPairSync('ec',{namedCurve:'prime256v1'}),key=k.publicKey.export({format:'jwk'}),a=await ownerActor(),c=store.issueChallenge(store.snapshot().revision,'enroll',a,key).result;
 const sig=sign('sha256',Buffer.from(canonical(['timor-help-private-enrollment/v1',a.uid,a.authTime,digest,c.challenge,c.nonce,key])),{key:k.privateKey,dsaEncoding:'ieee-p1363'}).toString('base64url');
 store.consumeChallenge(store.snapshot().revision,'enroll',await ownerActor(),{challenge:c.challenge,nonce:c.nonce,signature:sig});
 await verify(host.token,prospective,AbortSignal.timeout(3000)); // readiness only
 const wire=createDemoPrivateWire({project:PROJECT,store,verifySelf:verify,syntheticHostUid:host.uid});
 const rpc=(who:typeof owner)=>async(data:object)=>{
  const message=(data as {data?:{action?:string;op?:string}}).data;
  try {const out=await wire.call(who.token,data);console.log(JSON.stringify({role:who===owner?'owner':'host',op:message?.op??message?.action,phase:out?.phase??null,ok:true}));return out;}
  catch(e){console.log(JSON.stringify({role:who===owner?'owner':'host',op:message?.op??message?.action,ok:false}));throw e;}
 };
 const h=await GuidanceClient.connectPrivateLedger(lease(host.uid),rpc(host)),o=await GuidanceClient.connectPrivateLedger(lease(owner.uid),rpc(owner));
 t.after(()=>{h.close();o.close();});
 async function until(fn:()=>boolean){for(let i=0;i<100;i++){if(fn())return;await wait(5);}throw Error('fixture wait');}
 return {store,owner,host,h,o,wire,rpc,until};
}
test('actual two GuidanceClients versioned registration, both-live request/accept/local consent, fixed surface, hint and STOP',async t=>{
 assert.equal(PRIVATE_HELP_WIRE_READY,false);assert.throws(createProductionPrivateWire);
 const f=await fixture(t);assert.equal(f.h.view().identity.verified,true);assert.equal(f.o.view().identity.verified,true);
 // Old wire denied rather than silently accepting a legacy registration.
 await assert.rejects(f.wire.call(f.host.token,{action:'issueDevice',publicKey:{}}));
 await assert.rejects(f.wire.call(f.host.token,{protocol:'private-ledger-v1',data:{action:'registerDevice',challenge:'old',signature:'old'}}));
 await f.o.poll();const request=f.h.request(f.owner.uid);await f.until(()=>f.wire.waitingSetup()==='request');await Promise.all([request,f.o.poll()]);
 const scope=f.h.view().snapshot!.scope;assert.equal(f.o.view().snapshot?.phase,'requested');assert.equal(f.h.view().local,'waiting');
 const accept=f.o.accept(scope);await f.until(()=>f.wire.waitingSetup()==='accept');await Promise.all([accept,f.h.poll()]);assert.equal(f.h.view().local,'waiting');assert.equal(f.h.view().snapshot?.phase,'helper-accepted');
 await assert.rejects(f.o.hint(scope,'java','highlight'));
 const consent=f.h.consent(scope);await f.until(()=>f.wire.waitingSetup()==='consent');await Promise.all([consent,f.o.poll()]);assert.equal(f.h.view().local,'active');assert.equal(f.o.view().snapshot?.phase,'active');
 await f.h.poll();await f.o.poll();assert.ok(f.o.view().remoteSurface);
 const hint=f.o.hint(scope,'java','highlight');await f.until(()=>f.wire.waitingHint());await Promise.all([hint,f.h.poll()]);assert.equal(f.h.view().surface.marker,'java');
 f.h.stop();assert.equal(f.h.view().snapshot,null);assert.equal(f.h.view().surface.marker,null);await f.until(()=>f.store.readCurrent(scope)===null);await f.o.poll();assert.equal(f.o.view().snapshot,null);
});
test('actual old GuidanceClient wire cannot downgrade; revoked owner during both-live setup cannot create request',async t=>{
 const f=await fixture(t);
 await assert.rejects(GuidanceClient.connect(lease(f.host.uid),f.rpc(f.host)));
 assert.equal(f.store.snapshot().result.session,null);
 await wait(1100);await f.o.poll();
 const request=f.h.request(f.owner.uid);void request.catch(()=>undefined);await f.until(()=>f.wire.waitingSetup()==='request');
 await admin.revokeRefreshTokens(f.owner.uid);
 await assert.rejects(f.o.poll());await assert.rejects(request);
 assert.equal(f.store.snapshot().result.session,null);assert.equal(f.wire.waitingSetup(),null);
 assert.equal(f.h.view().snapshot,null);assert.equal(f.o.view().snapshot,null);
});
