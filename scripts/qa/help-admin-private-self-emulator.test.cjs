'use strict';
// Actual official Admin SDK14.7.0 against fixed synthetic Auth emulator.
// Admin is fixture-only seeding/revocation; no actual user/project/account.
const {test,after}=require('node:test');
const assert=require('node:assert/strict');
const {createHash,generateKeyPairSync,sign}=require('node:crypto');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {initializeApp,deleteApp}=require('firebase-admin/app');
const {getAuth}=require('firebase-admin/auth');
const {ADMIN_PRIVATE_SELF_READY,createDemoAdminPrivateSelf,createProductionAdminPrivateSelf}=require('../../functions/help-admin-private-self-draft.cjs');
const PROJECT='demo-own-guidance-dual-self',HOST='127.0.0.1:9199';
assert.equal(process.env.FIREBASE_AUTH_EMULATOR_HOST,HOST);
const app=initializeApp({projectId:PROJECT}),admin=getAuth(app);
after(()=>deleteApp(app));
const deny=/Admin private self proof unavailable/,wait=ms=>new Promise(r=>setTimeout(r,ms));
let counter=0;
async function synthetic(uid,explicitWorker=true){
 const email=uid+'@example.invalid',subject='google-'+uid;
 const imported=await admin.importUsers([{uid,email,emailVerified:true,providerData:[{uid:subject,providerId:'google.com',email}]}]);assert.equal(imported.failureCount,0);
 // Explicit negative worker authority only for synthetic fixture; missing
 // normal claims are deliberately denied, and no live user is modified.
 if(explicitWorker)await admin.setCustomUserClaims(uid,{timorWorker:false});
 const r=await fetch('http://'+HOST+'/identitytoolkit.googleapis.com/v1/accounts:signInWithIdp?key=fake-api-key',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({requestUri:'http://localhost',postBody:new URLSearchParams({providerId:'google.com',id_token:JSON.stringify({sub:subject,email,email_verified:true})}).toString(),returnSecureToken:true})});assert.equal(r.status,200);const j=await r.json();assert.equal(j.localId,uid);return{uid,email,subject,token:j.idToken};
}
async function fixture(wireNames=false,hostExplicitWorker=true){
 const i=++counter,owner=await synthetic((wireNames?'wire-owner-':'admin-self-owner-')+i),host=await synthetic((wireNames?'wire-host-':'admin-self-host-')+i,hostExplicitWorker),hash=createHash('sha256').update(owner.subject).digest('hex');
 const scope={request:'synthetic-request',generation:'synthetic-generation',hostUid:host.uid,helperUid:owner.uid,hostDevice:'host-device',helperDevice:'helper-device',target:'launcher-window'};
 const initialPin={v:1,ownerUid:owner.uid,googleSubjectSha256:hash,createdAt:Date.now()};
 let pin=initialPin,markers={firestore:false,rtdb:false},friendship={accepted:true,gateOpen:true},pinReads=0,pinHook=null;
 const calls=[],verified=new Map();
 // Explicit SDK adapter wrapper records only expected synthetic call
 // identity and checkRevoked boolean; never calls peer getUser or lists.
 const auth={app,async verifyIdToken(token,checkRevoked){assert.equal(checkRevoked,true);assert.ok([owner.token,host.token].includes(token));const result=await admin.verifyIdToken(token,true);verified.set(result.uid,true);calls.push({kind:'verify',uid:result.uid});return result;},async getUser(uid){assert.equal(verified.get(uid),true);assert.ok([owner.uid,host.uid].includes(uid));calls.push({kind:'self',uid});return admin.getUser(uid);}};
 const tokenOwner=token=>token===owner.token?owner:token===host.token?host:null;
 const verify=createDemoAdminPrivateSelf({project:PROJECT,auth,readPin:async()=>{pinReads++;return pinHook?pinHook(pin,pinReads):pin;},readSelfMarkers:async({uid,token})=>{assert.equal(tokenOwner(token)?.uid,uid);return markers;},readSelfFriendship:async({uid,token,scope:s})=>{assert.equal(tokenOwner(token)?.uid,uid);assert.equal(s.hostUid,host.uid);assert.equal(s.helperUid,owner.uid);return friendship;}});
 return {owner,host,scope,initialPin,verify,calls,auth,setPin:v=>{pin=v;},pinHook:f=>{pinHook=f;},pinReads:()=>pinReads,markers:m=>{markers=m;},friendship:b=>{friendship=b;}};
}
test('real SDK verifyIdToken(true) + exact current self UserRecord, immutable provider pin; no peer lookup',async()=>{
 assert.equal(ADMIN_PRIVATE_SELF_READY,false);assert.throws(createProductionAdminPrivateSelf,deny);
 const f=await fixture(),a=await f.verify(f.owner.token,f.scope),b=await f.verify(f.host.token,f.scope);
 assert.equal(a.uid,f.owner.uid);assert.equal(a.role,'helper');assert.equal(b.uid,f.host.uid);assert.equal(b.role,'host');
 assert.deepEqual(f.calls,[{kind:'verify',uid:f.owner.uid},{kind:'self',uid:f.owner.uid},{kind:'verify',uid:f.host.uid},{kind:'self',uid:f.host.uid}]);
 const current=await admin.getUser(f.owner.uid);assert.equal(current.disabled,false);assert.equal(current.customClaims.timorWorker,false);assert.equal(current.providerData.find(x=>x.providerId==='google.com').uid,f.owner.subject);assert.ok(Number.isFinite(Date.parse(current.tokensValidAfterTime)));
});
test('actual current custom claim changed behind old token, and missing current object never default allow',async()=>{
 const f=await fixture();await f.verify(f.owner.token,f.scope);
 await admin.setCustomUserClaims(f.owner.uid,{timorWorker:true});await assert.rejects(f.verify(f.owner.token,f.scope),deny);
 await admin.setCustomUserClaims(f.owner.uid,null);const u=await admin.getUser(f.owner.uid);assert.deepEqual(u.customClaims,{});await assert.rejects(f.verify(f.owner.token,f.scope),deny);
 await admin.setCustomUserClaims(f.owner.uid,{timorWorker:'unknown'});await assert.rejects(f.verify(f.owner.token,f.scope),deny);
 await admin.setCustomUserClaims(f.owner.uid,{timorWorker:false});assert.equal((await f.verify(f.owner.token,f.scope)).verified,true);
});
test('actual Auth revoke, disabled and deleted synthetic self denied by SDK/current check',async()=>{
 const f=await fixture();await f.verify(f.owner.token,f.scope);await f.verify(f.host.token,f.scope);
 await wait(1100);await admin.revokeRefreshTokens(f.owner.uid);await assert.rejects(f.verify(f.owner.token,f.scope),deny);
 await admin.updateUser(f.host.uid,{disabled:true});await assert.rejects(f.verify(f.host.token,f.scope),deny);
 await admin.deleteUser(f.host.uid);await assert.rejects(f.verify(f.host.token,f.scope),deny);
});
test('missing/mismatched private pin, pin change, both deletion markers and friendship never inferred',async()=>{
 const f=await fixture();f.setPin(null);await assert.rejects(f.verify(f.owner.token,f.scope),deny);assert.equal(f.calls.length,0);
 f.setPin({...f.initialPin,googleSubjectSha256:'0'.repeat(64)});await assert.rejects(f.verify(f.owner.token,f.scope),deny);
 f.setPin(f.initialPin);f.markers({firestore:false,rtdb:true});await assert.rejects(f.verify(f.host.token,f.scope),deny);
 f.markers({firestore:true,rtdb:false});await assert.rejects(f.verify(f.host.token,f.scope),deny);
 f.markers({firestore:false});await assert.rejects(f.verify(f.host.token,f.scope),deny);
 f.markers({firestore:false,rtdb:false});f.friendship({accepted:false,gateOpen:true});await assert.rejects(f.verify(f.host.token,f.scope),deny);
 f.friendship({accepted:true,gateOpen:true});const previous=f.pinReads();f.pinHook((p,i)=>i===previous+1?p:{...p,createdAt:p.createdAt-1});await assert.rejects(f.verify(f.host.token,f.scope),deny);
});
test('actual SDK demo proof injected into existing private wire, exact P256 registration and signed current, revoke denies',async t=>{
 const f=await fixture(true),{createDemoPrivateLedger}=require('../../functions/help-private-ledger-draft.cjs'),{createDemoPrivateWire}=require('../../functions/help-private-wire-draft.cjs'),{canonical,registration,command}=require('../../functions/help-broker.cjs');
 const directory=fs.mkdtempSync(path.join(os.tmpdir(),'timor-help-ledger-demo-'));fs.chmodSync(directory,0o700);
 const store=createDemoPrivateLedger({directory,initialize:true});store.start();t.after(()=>{store.close();fs.rmSync(directory,{recursive:true,force:true});});
 const actor=async()=>{const p=await f.verify(f.owner.token,f.scope);return {uid:p.uid,role:p.role,authTime:p.authTime,verified:true,googleSubjectSha256:f.initialPin.googleSubjectSha256};};
 const owner=generateKeyPairSync('ec',{namedCurve:'prime256v1'}),jwk=owner.publicKey.export({format:'jwk'}),a=await actor(),c=store.issueChallenge(store.snapshot().revision,'enroll',a,jwk).result;
 const sig=sign('sha256',Buffer.from(canonical(['timor-help-private-enrollment/v1',a.uid,a.authTime,a.googleSubjectSha256,c.challenge,c.nonce,jwk])),{key:owner.privateKey,dsaEncoding:'ieee-p1363'}).toString('base64url');
 store.consumeChallenge(store.snapshot().revision,'enroll',await actor(),{challenge:c.challenge,nonce:c.nonce,signature:sig});f.setPin(store.snapshot().result.pin);
 const wire=createDemoPrivateWire({project:PROJECT,store,verifySelf:f.verify,syntheticHostUid:f.host.uid}),envelope=data=>({protocol:'private-ledger-v1',data});
 const host=generateKeyPairSync('ec',{namedCurve:'prime256v1'}),hostKey=host.publicKey.export({format:'jwk'});
 const challenge=await wire.call(f.host.token,envelope({action:'issueDevice',publicKey:hostKey}));
 const proof=sign('sha256',Buffer.from(canonical(registration(f.host.uid,challenge.challenge,challenge.nonce,hostKey))),{key:host.privateKey,dsaEncoding:'ieee-p1363'}).toString('base64url');
 const reg=await wire.call(f.host.token,envelope({action:'registerDevice',challenge:challenge.challenge,nonce:challenge.nonce,signature:proof}));
 const at=Date.now(),data={action:'command',op:'current',device:reg.device,generation:reg.generation,seq:1,at,payload:{}};
 data.signature=sign('sha256',Buffer.from(canonical(command(f.host.uid,reg.device,reg.generation,1,at,'current',{}))),{key:host.privateKey,dsaEncoding:'ieee-p1363'}).toString('base64url');
 assert.deepEqual(await wire.call(f.host.token,envelope(data)),{none:true});
 await admin.setCustomUserClaims(f.host.uid,{timorWorker:true});await assert.rejects(wire.call(f.host.token,envelope(data)));
 assert.equal(store.snapshot().result.session,null);assert.equal(JSON.stringify(store.snapshot().result).includes(f.host.token),false);
});

test('actual newly imported Auth account without explicit worker claim has optional customClaims and is denied',async()=>{
 const f=await fixture(false,false),u=await admin.getUser(f.host.uid);
 assert.equal(u.customClaims,undefined);
 await assert.rejects(f.verify(f.host.token,f.scope),deny);
 assert.deepEqual(f.calls,[{kind:'verify',uid:f.host.uid}]); // no second current-self read after strict token denial
});
test('actual current Google provider removal denies still-signed synthetic owner credential',async()=>{
 const f=await fixture();await f.verify(f.owner.token,f.scope);
 const before=await admin.getUser(f.owner.uid);assert.equal(before.providerData.some(p=>p.providerId==='google.com'),true);
 await admin.updateUser(f.owner.uid,{providersToUnlink:['google.com']});
 const after=await admin.getUser(f.owner.uid);assert.equal(after.providerData.some(p=>p.providerId==='google.com'),false);
 await assert.rejects(f.verify(f.owner.token,f.scope),deny);
});
