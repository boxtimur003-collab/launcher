'use strict';
const assert=require('node:assert/strict');
const {initializeApp,deleteApp}=require('firebase-admin/app');const {getAuth}=require('firebase-admin/auth');const {getFirestore}=require('firebase-admin/firestore');const {getDatabase}=require('firebase-admin/database');
const {OWNER_ENROLLMENT_READY,createProductionOwnerEnrollment}=require('./owner-enrollment-draft.cjs');
const {PROJECT,AUTH,FS,DB,makeDemoEnrollment}=require('./emulator-adapter.cjs');
if(process.env.FIREBASE_AUTH_EMULATOR_HOST!==AUTH||process.env.FIRESTORE_EMULATOR_HOST!==FS||process.env.FIREBASE_DATABASE_EMULATOR_HOST!==DB||!PROJECT.startsWith('demo-'))throw Error('Local emulators only');
const app=initializeApp({projectId:PROJECT,databaseURL:'https://'+PROJECT+'-default-rtdb.firebaseio.com'}),auth=getAuth(app),fs=getFirestore(app),db=getDatabase(app);
const uid='synthetic-initial-owner',newUid='synthetic-reissued-owner',email='owner-bootstrap@example.invalid',other='synthetic-other';
let offset=0;const service=makeDemoEnrollment({app,auth,firestore:fs,db,clock:()=>Date.now()+offset});
const delay=ms=>new Promise(r=>setTimeout(r,ms));
async function importUser(who,mail,extra={}){const result=await auth.importUsers([{uid:who,email:mail,emailVerified:true,providerData:[{uid:'google-'+who,providerId:'google.com',email:mail}],...extra}]);assert.equal(result.failureCount,0);}
async function signGoogle(who,mail){
 const r=await fetch('http://'+AUTH+'/identitytoolkit.googleapis.com/v1/accounts:signInWithIdp?key=fake-api-key',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({requestUri:'http://localhost',postBody:new URLSearchParams({providerId:'google.com',id_token:JSON.stringify({sub:'google-'+who,email:mail,email_verified:true})}).toString(),returnSecureToken:true}),signal:AbortSignal.timeout(5000)});
 assert.equal(r.status,200);const body=await r.json();assert.equal(body.localId,who);return 'Bearer '+body.idToken;
}
async function signPassword(){
 const r=await fetch('http://'+AUTH+'/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake-api-key',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email,password:'fixture-only-password',returnSecureToken:true}),signal:AbortSignal.timeout(5000)});
 assert.equal(r.status,200);return 'Bearer '+(await r.json()).idToken;
}
async function directFS(token,path,method='GET',body){const r=await fetch('http://'+FS+'/v1/projects/'+PROJECT+'/databases/(default)/documents/'+path,{method,headers:{Authorization:token,'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(5000)});return r.status;}
async function directDB(token,path,value){const url=new URL('http://'+DB+'/'+path+'.json');url.searchParams.set('ns',PROJECT+'-default-rtdb');url.searchParams.set('auth',token.slice(7));const r=await fetch(url,{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify(value),signal:AbortSignal.timeout(5000)});return r.status;}
(async()=>{
 assert.equal(OWNER_ENROLLMENT_READY,false);assert.throws(createProductionOwnerEnrollment);
 await importUser(uid,email);await importUser(other,'other-bootstrap@example.invalid');
 let token=await signGoogle(uid,email);
 const otherToken=await signGoogle(other,'other-bootstrap@example.invalid');
 await assert.rejects(service.call(otherToken,{action:'begin'}));
 await assert.rejects(service.call(token,{action:'begin',uid:other}));
 await assert.rejects(service.call('Bearer forged.fixture.token',{action:'begin'}));
 await auth.updateUser(uid,{password:'fixture-only-password'});
 await assert.rejects(service.call(await signPassword(),{action:'begin'}));
 token=await signGoogle(uid,email);
 await db.ref('deletedAccounts/'+uid).set(true);await assert.rejects(service.call(token,{action:'begin'}));await db.ref('deletedAccounts/'+uid).remove();
 await fs.doc('deletedAccounts/'+uid).set({fixture:true});await assert.rejects(service.call(token,{action:'begin'}));await fs.doc('deletedAccounts/'+uid).delete();
 await auth.updateUser(uid,{disabled:true});await assert.rejects(service.call(token,{action:'begin'}));await auth.updateUser(uid,{disabled:false});
 token=await signGoogle(uid,email);
 const stale=await service.call(token,{action:'begin'});
 assert.equal(stale.status,'confirm-required');assert.equal(Object.keys(stale).sort().join(','),'challenge,expiresAt,status');
 assert.equal(await directFS(token,'ownerEnrollmentChallenges/current'),403);
 assert.equal(await directFS(token,'ownerEnrollment/current','PATCH',{fields:{ownerUid:{stringValue:other}}}),403);
 assert.notEqual(await directDB(token,'ownerEnrollment/current',{ownerUid:other}),200);
 // Revoke between explicit challenge and confirmation: no pin created.
 await delay(1100);await auth.revokeRefreshTokens(uid);
 await assert.rejects(service.call(token,{action:'confirm-owner-enrollment',challenge:stale.challenge}));
 assert.equal((await fs.doc('ownerEnrollment/current').get()).exists,false);
 offset+=61000;token=await signGoogle(uid,email);
 const challenge=await service.call(token,{action:'begin'});
 await assert.rejects(service.call(otherToken,{action:'confirm-owner-enrollment',challenge:challenge.challenge}));
 const attempts=await Promise.allSettled([service.call(token,{action:'confirm-owner-enrollment',challenge:challenge.challenge}),service.call(token,{action:'confirm-owner-enrollment',challenge:challenge.challenge})]);
 assert.equal(attempts.filter(x=>x.status==='fulfilled').length,1);assert.equal(attempts.filter(x=>x.status==='rejected').length,1);
 assert.deepEqual(attempts.find(x=>x.status==='fulfilled').value,{status:'enrolled'});
 const pin=(await fs.doc('ownerEnrollment/current').get()).data();assert.equal(pin.ownerUid,uid);assert.match(pin.googleSubjectSha256,/^[a-f0-9]{64}$/);assert.equal((await fs.doc('ownerEnrollmentChallenges/current').get()).exists,false);
 assert.equal(await directFS(token,'ownerEnrollment/current'),403);assert.equal(await directFS(token,'ownerEnrollment/current','PATCH',{fields:{ownerUid:{stringValue:other}}}),403);
 await assert.rejects(service.call(token,{action:'confirm-owner-enrollment',challenge:challenge.challenge}));
 assert.deepEqual(await service.call(token,{action:'begin'}),{status:'already-enrolled'});
 assert.equal((await service.verifyPinnedActor(token)).uid,uid);
 await db.ref('deletedAccounts/'+uid).set(true);await assert.rejects(service.verifyPinnedActor(token));await db.ref('deletedAccounts/'+uid).remove();
 await fs.doc('deletedAccounts/'+uid).set({fixture:true});await assert.rejects(service.verifyPinnedActor(token));await fs.doc('deletedAccounts/'+uid).delete();
 await delay(1100);await auth.revokeRefreshTokens(uid);await assert.rejects(service.verifyPinnedActor(token));
 // Reassignment of the same verified email to a new Google UID cannot replace pin.
 await auth.deleteUser(uid);await importUser(newUid,email);
 const replacement=await signGoogle(newUid,email);
 await assert.rejects(service.call(replacement,{action:'begin'}));await assert.rejects(service.verifyPinnedActor(replacement));
 assert.deepEqual((await fs.doc('ownerEnrollment/current').get()).data(),pin);
 console.log('ACTUAL Auth/Firestore/RTDB emulator PASS: self-only verified Google token, password/forged/wrong/deleted/disabled denied; direct client read/write denied; revoked challenge rejected; exactly one concurrent immutable create; replay denied; pinned actor rechecked; same-email replacement refused. No Auth listing, no live access.');
})().finally(async()=>{await fs.terminate();await deleteApp(app);}).catch(e=>{console.error('PROOF FAILED',e.stack);process.exitCode=1;});
