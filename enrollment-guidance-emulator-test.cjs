'use strict';
const assert=require('node:assert/strict');
const {generateKeyPairSync,sign}=require('node:crypto');
const {initializeApp,deleteApp}=require('firebase-admin/app');const {getAuth}=require('firebase-admin/auth');const {getFirestore,FieldValue}=require('firebase-admin/firestore');const {getDatabase}=require('firebase-admin/database');
const {PROJECT,AUTH,FS,DB,makeDemoEnrollment}=require('./emulator-adapter.cjs');
const {makeEnrolledHelpBoundaryFixture,ENROLLED_HELP_BOUNDARY_READY}=require('./enrolled-help-boundary-draft.cjs');
const {canonical,registration,command}=require('./help-broker.cjs');
if(process.env.FIREBASE_AUTH_EMULATOR_HOST!==AUTH||process.env.FIRESTORE_EMULATOR_HOST!==FS||process.env.FIREBASE_DATABASE_EMULATOR_HOST!==DB||!PROJECT.startsWith('demo-'))throw Error('Local emulators only');
const app=initializeApp({projectId:PROJECT,databaseURL:'https://'+PROJECT+'-default-rtdb.firebaseio.com'}),auth=getAuth(app),fs=getFirestore(app),db=getDatabase(app);
const OWNER='synthetic-initial-owner',HOST='synthetic-guidance-friend',HOST2='synthetic-guidance-friend-two',EMAIL='owner-bootstrap@example.invalid';
let wall=Date.now();const clock=()=>wall;const enroll=makeDemoEnrollment({app,auth,firestore:fs,db,clock});
const boundary=makeEnrolledHelpBoundaryFixture({auth,firestore:fs,serverTimestamp:()=>FieldValue.serverTimestamp(),ownerEmail:EMAIL,clock,
 readPin:async()=>{const p=await fs.doc('ownerEnrollment/current').get();return p.exists?p.data():null;},
 deletedStatus:async who=>{const [f,r]=await Promise.all([fs.doc('deletedAccounts/'+who).get(),db.ref('deletedAccounts/'+who).get()]);return {firestore:f.exists,rtdb:r.exists()};}
});
const delay=ms=>new Promise(r=>setTimeout(r,ms));
async function importUser(who,email){const result=await auth.importUsers([{uid:who,email,emailVerified:true,providerData:[{uid:'google-'+who,providerId:'google.com',email}]}]);assert.equal(result.failureCount,0);}
async function signGoogle(who,email){const r=await fetch('http://'+AUTH+'/identitytoolkit.googleapis.com/v1/accounts:signInWithIdp?key=fake-api-key',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({requestUri:'http://localhost',postBody:new URLSearchParams({providerId:'google.com',id_token:JSON.stringify({sub:'google-'+who,email,email_verified:true})}).toString(),returnSecureToken:true}),signal:AbortSignal.timeout(6000)});assert.equal(r.status,200);const body=await r.json();assert.equal(body.localId,who);wall=Math.max(wall,Date.now());return body.idToken;}
async function invoke(token,data){wall+=50;return (await boundary.call(token,{data})).result;}
async function device(uid,token){
 const pair=generateKeyPairSync('ec',{namedCurve:'prime256v1'}),j=pair.publicKey.export({format:'jwk'}),key={kty:j.kty,crv:j.crv,x:j.x,y:j.y};
 const proof=body=>sign('sha256',Buffer.from(canonical(body)),{key:pair.privateKey,dsaEncoding:'ieee-p1363'}).toString('base64url');
 const c=await invoke(token,{action:'issueDevice',publicKey:key});const d=await invoke(token,{action:'registerDevice',challenge:c.challenge,signature:proof(registration(uid,c.challenge,c.nonce,key))});let seq=0;
 return {d,async call(op,payload={},override={}){const at=wall+50,next=seq+1,data={action:'command',op,device:d.device,generation:d.generation,seq:next,at,payload,signature:proof(command(uid,d.device,d.generation,next,at,op,payload)),...override};const out=await invoke(token,data);seq=next;return out;}};
}
async function active(hostUid,hostToken,ownerToken){
 const host=await device(hostUid,hostToken),helper=await device(OWNER,ownerToken);assert.equal(host.d.ownerUid,OWNER);assert.equal(helper.d.ownerUid,OWNER);
 assert.deepEqual(await helper.call('current'),{none:true});const pending=await host.call('request',{ownerUid:host.d.ownerUid});const scope=pending.scope,p={request:scope.request,generation:scope.generation};
 assert.equal(pending.phase,'requested');assert.equal(scope.hostUid,hostUid);assert.equal(scope.helperUid,OWNER);assert.equal((await helper.call('accept',p)).phase,'helper-accepted');
 await assert.rejects(helper.call('action',{...p,tile:'java',operation:'highlight'}));await assert.rejects(helper.call('consent',p));
 assert.equal((await host.call('consent',p)).phase,'active');return {host,helper,p,scope};
}
async function directFS(token,path,method='GET',body){const r=await fetch('http://'+FS+'/v1/projects/'+PROJECT+'/databases/(default)/documents/'+path,{method,headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(6000)});return r.status;}
(async()=>{
 assert.equal(ENROLLED_HELP_BOUNDARY_READY,false);await importUser(OWNER,EMAIL);await importUser(HOST,'friend-guidance@example.invalid');await importUser(HOST2,'friend-two-guidance@example.invalid');
 for(const host of [HOST,HOST2])await fs.doc('friendships/'+[OWNER,host].sort().join('_')).set({status:'accepted',users:[OWNER,host].sort()});
 let ownerToken=await signGoogle(OWNER,EMAIL),hostToken=await signGoogle(HOST,'friend-guidance@example.invalid');
 assert.equal((await fs.doc('ownerEnrollment/current').get()).exists,false);await assert.rejects(device(HOST,hostToken));await assert.rejects(device(OWNER,ownerToken));
 const challenge=await enroll.call('Bearer '+ownerToken,{action:'begin'});
 assert.deepEqual(await enroll.call('Bearer '+ownerToken,{action:'confirm-owner-enrollment',challenge:challenge.challenge}),{status:'enrolled'});
 const pin=(await fs.doc('ownerEnrollment/current').get()).data();assert.equal(pin.ownerUid,OWNER);
 assert.notEqual(await directFS(ownerToken,'ownerEnrollment/current'),200);assert.notEqual(await directFS(ownerToken,'ownerEnrollment/current','PATCH',{fields:{ownerUid:{stringValue:HOST}}}),200);
 let p=await active(HOST,hostToken,ownerToken);
 assert.notEqual(await directFS(ownerToken,'helpBrokerSessions/'+p.scope.request),200);
 await assert.rejects(p.helper.call('action',{...p.p,tile:'desktop',operation:'choose'}));await assert.rejects(p.helper.call('action',{...p.p,tile:'java',operation:'highlight',pixels:'fake'}));
 await p.helper.call('action',{...p.p,tile:'java',operation:'highlight'});const hint=await p.host.call('heartbeat',p.p);assert.equal(hint.action.tile,'java');assert.equal((await p.host.call('read',p.p)).action,undefined);
 wall+=300;await p.helper.call('action',{...p.p,tile:'connection',operation:'choose'});await delay(1100);await auth.revokeRefreshTokens(OWNER);
 const revoke=await p.host.call('heartbeat',p.p);assert.equal(revoke.ended,true);assert.equal(revoke.action,undefined);
 let row=(await fs.doc('helpBrokerSessions/'+p.scope.request).get()).data();assert.equal(row.phase,'ended');assert.equal(row.pendingAction,null);await assert.rejects(p.helper.call('current'));
 // New actual Google auth on same immutable owner; independent host session.
 wall+=12000;ownerToken=await signGoogle(OWNER,EMAIL);hostToken=await signGoogle(HOST2,'friend-two-guidance@example.invalid');p=await active(HOST2,hostToken,ownerToken);
 await p.helper.call('action',{...p.p,tile:'java',operation:'highlight'});await db.ref('deletedAccounts/'+HOST2).set(true);
 const blocked=await p.helper.call('heartbeat',p.p);assert.equal(blocked.ended,true);assert.equal(blocked.action,undefined);
 row=(await fs.doc('helpBrokerSessions/'+p.scope.request).get()).data();assert.equal(row.phase,'ended');assert.equal(row.pendingAction,null);
 assert.deepEqual((await fs.doc('ownerEnrollment/current').get()).data(),pin);
 console.log('ACTUAL Auth/Firestore/RTDB composition: immutable self pin, exact signed own guidance, separate consent, private client rules, one-shot hints, revoked owner and deleted peer end actual transactional session; no live access/physical consent/native control.');
})().finally(async()=>{await fs.terminate();await deleteApp(app);}).catch(e=>{console.error('PROOF FAILED',e.stack);process.exitCode=1;});
