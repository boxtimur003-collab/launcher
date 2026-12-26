'use strict';
const assert=require('node:assert/strict');
const {initializeApp,deleteApp}=require('firebase-admin/app');const {getAuth}=require('firebase-admin/auth');
const {makeOwnerEnrollmentFixture}=require('./owner-enrollment-draft.cjs');
const PROJECT='demo-timor-owner-enroll',AUTH='127.0.0.1:9193';
if(process.env.FIREBASE_AUTH_EMULATOR_HOST!==AUTH||process.env.FIRESTORE_EMULATOR_HOST||process.env.FIREBASE_DATABASE_EMULATOR_HOST)throw Error('Auth-only local emulator required');
const app=initializeApp({projectId:PROJECT}),auth=getAuth(app);
const uid='synthetic-initial-owner',newUid='synthetic-reissued-owner',email='owner-bootstrap@example.invalid',other='synthetic-other';
let offset=0,pin=null,challenge=null,writes=0,deleted={rtdb:false,firestore:false};const clock=()=>Date.now()+offset;
const ports={
  verifyIdToken:(token,check)=>{assert.equal(check,true);return auth.verifyIdToken(token,true);},
  getAuthUser:who=>auth.getUser(who),
  deletedStatus:async()=>({...deleted}),
  readPin:async()=>pin&&structuredClone(pin),
  issueChallenge:async c=>{if(pin||challenge&&challenge.expiresAt>clock())throw Error('conflict');challenge=structuredClone(c);return {issued:true,challenge:structuredClone(c)};},
  consumeAndCreatePin:async x=>{if(pin||!challenge||challenge.ownerUid!==x.pin.ownerUid||challenge.authTime!==x.authTime||challenge.googleSubjectSha256!==x.pin.googleSubjectSha256||challenge.nonceHash!==x.nonceHash||challenge.expiresAt<=clock()||deleted.firestore)throw Error('conflict');pin=structuredClone(x.pin);challenge=null;writes++;return {created:true,pin:structuredClone(pin)};}
};
const service=makeOwnerEnrollmentFixture({ownerEmail:email,ports,clock});
const delay=ms=>new Promise(r=>setTimeout(r,ms));
async function importUser(who,mail,extra={}){const result=await auth.importUsers([{uid:who,email:mail,emailVerified:true,providerData:[{uid:'google-'+who,providerId:'google.com',email:mail}],...extra}]);assert.equal(result.failureCount,0);}
async function signGoogle(who,mail){const r=await fetch('http://'+AUTH+'/identitytoolkit.googleapis.com/v1/accounts:signInWithIdp?key=fake-api-key',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({requestUri:'http://localhost',postBody:new URLSearchParams({providerId:'google.com',id_token:JSON.stringify({sub:'google-'+who,email:mail,email_verified:true})}).toString(),returnSecureToken:true}),signal:AbortSignal.timeout(5000)});assert.equal(r.status,200);const body=await r.json();assert.equal(body.localId,who);return 'Bearer '+body.idToken;}
async function signPassword(){const r=await fetch('http://'+AUTH+'/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake-api-key',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email,password:'fixture-only-password',returnSecureToken:true}),signal:AbortSignal.timeout(5000)});assert.equal(r.status,200);return 'Bearer '+(await r.json()).idToken;}
(async()=>{
 await importUser(uid,email);await importUser(other,'other-bootstrap@example.invalid');
 let token=await signGoogle(uid,email);
 const otherToken=await signGoogle(other,'other-bootstrap@example.invalid');
 await assert.rejects(service.call(otherToken,{action:'begin'}));await assert.rejects(service.call(token,{action:'begin',uid:other}));await assert.rejects(service.call('Bearer forged.fixture.token',{action:'begin'}));
 await auth.updateUser(uid,{password:'fixture-only-password'});await assert.rejects(service.call(await signPassword(),{action:'begin'}));
 token=await signGoogle(uid,email);
 deleted={rtdb:true,firestore:false};await assert.rejects(service.call(token,{action:'begin'}));deleted={rtdb:false,firestore:true};await assert.rejects(service.call(token,{action:'begin'}));deleted={rtdb:false,firestore:false};
 await auth.updateUser(uid,{disabled:true});await assert.rejects(service.call(token,{action:'begin'}));await auth.updateUser(uid,{disabled:false});
 token=await signGoogle(uid,email);const stale=await service.call(token,{action:'begin'});assert.equal(stale.status,'confirm-required');
 await delay(1100);await auth.revokeRefreshTokens(uid);await assert.rejects(service.call(token,{action:'confirm-owner-enrollment',challenge:stale.challenge}));assert.equal(pin,null);
 offset+=61000;token=await signGoogle(uid,email);const c=await service.call(token,{action:'begin'});
 const attempts=await Promise.allSettled([service.call(token,{action:'confirm-owner-enrollment',challenge:c.challenge}),service.call(token,{action:'confirm-owner-enrollment',challenge:c.challenge})]);
 assert.equal(attempts.filter(x=>x.status==='fulfilled').length,1);assert.equal(writes,1);assert.equal(pin.ownerUid,uid);
 await assert.rejects(service.call(token,{action:'confirm-owner-enrollment',challenge:c.challenge}));
 assert.deepEqual(await service.call(token,{action:'begin'}),{status:'already-enrolled'});assert.equal((await service.verifyPinnedActor(token)).uid,uid);
 await delay(1100);await auth.revokeRefreshTokens(uid);await assert.rejects(service.verifyPinnedActor(token));
 const previous=structuredClone(pin);await auth.deleteUser(uid);await importUser(newUid,email);const replacement=await signGoogle(newUid,email);await assert.rejects(service.call(replacement,{action:'begin'}));await assert.rejects(service.verifyPinnedActor(replacement));assert.deepEqual(pin,previous);
 console.log('ACTUAL Auth emulator Google token/current self Auth record, forged/password/wrong/disabled/revoked/same-email new UID denied; synthetic in-memory CAS/deletion ports PASS. No Firestore/RTDB actual emulator or live calls claimed.');
})().finally(()=>deleteApp(app)).catch(e=>{console.error('PROOF FAILED',e.stack);process.exitCode=1;});
