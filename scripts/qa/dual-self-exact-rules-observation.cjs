'use strict';
const assert=require('node:assert/strict'),fsNative=require('node:fs'),{createHash}=require('node:crypto');
const {initializeApp,deleteApp}=require('firebase-admin/app'),{getAuth}=require('firebase-admin/auth'),{getFirestore}=require('firebase-admin/firestore'),{getDatabase}=require('firebase-admin/database');
const PROJECT='demo-own-guidance-dual-self',AUTH='127.0.0.1:9199',FS='127.0.0.1:8099',DB='127.0.0.1:9039',NS=PROJECT+'-default-rtdb';
assert.equal(process.env.FIREBASE_AUTH_EMULATOR_HOST,AUTH);assert.equal(process.env.FIRESTORE_EMULATOR_HOST,FS);assert.equal(process.env.FIREBASE_DATABASE_EMULATOR_HOST,DB);
const hash=p=>createHash('sha256').update(fsNative.readFileSync(p)).digest('hex');
assert.equal(hash('firestore.rules'),'65cea1bc7a1c56e026e9332f3eb37dec4e28ae7b0e8ba5752ffb1ae49c3207e6');assert.equal(hash('database.rules.json'),'0540af281d3a4cb2289eb0407dcf1f8d607d8dc7473ab11ec74e07fd9a1a1b12');
const ownerLiteral=fsNative.readFileSync('firestore.rules','utf8').match(/function gateOwner\(\).*?email == '([^']+)'/)[1];
const app=initializeApp({projectId:PROJECT,databaseURL:'https://'+NS+'.firebaseio.com'}),auth=getAuth(app),db=getDatabase(app),store=getFirestore(app);
const OWNER='synthetic-owner',HOST='synthetic-host',OUT='synthetic-outsider',REPLACEMENT='synthetic-owner-replacement';
async function synthetic(uid,email){const res=await auth.importUsers([{uid,email,emailVerified:true,providerData:[{uid:'google-'+uid,providerId:'google.com',email}]}]);assert.equal(res.failureCount,0);const r=await fetch('http://'+AUTH+'/identitytoolkit.googleapis.com/v1/accounts:signInWithIdp?key=fake-api-key',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({requestUri:'http://localhost',postBody:new URLSearchParams({providerId:'google.com',id_token:JSON.stringify({sub:'google-'+uid,email,email_verified:true})}).toString(),returnSecureToken:true}),signal:AbortSignal.timeout(3000)});assert.equal(r.status,200);const j=await r.json();assert.equal(j.localId,uid);return j.idToken;}
async function call(url,options){const res=await fetch(url,{...options,redirect:'error',signal:AbortSignal.timeout(3000)});return {status:res.status,body:await res.json().catch(()=>null)};}
async function firestore(token,path,method='GET',body){return call('http://'+FS+'/v1/projects/'+PROJECT+'/databases/(default)/documents/'+path,{method,headers:{...(token?{Authorization:'Bearer '+token}:{}),...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});}
async function rtdb(token,path,method='GET',body){const u=new URL('http://'+DB+'/'+path+'.json');u.searchParams.set('ns',NS);if(token)u.searchParams.set('auth',token); // official ID token query, SYNTHETIC loopback only; never logged
return call(u,{method,headers:body!==undefined?{'Content-Type':'application/json'}:{},...(body!==undefined?{body:JSON.stringify(body)}:{})});}
const denied=(r,label)=>assert.ok([401,403].includes(r.status),label+' status='+r.status);
const ok=(r,label)=>assert.equal(r.status,200,label);
const fsAbsent=(r,label)=>{assert.equal(r.status,404,label);assert.equal(r.body?.error?.status,'NOT_FOUND');};
const rtAbsent=(r,label)=>{ok(r,label);assert.equal(r.body,null,label);};
const accepted=(r,label)=>{ok(r,label);assert.equal(r.body?.fields?.status?.stringValue,'accepted');assert.deepEqual(r.body.fields.users.arrayValue.values.map(v=>v.stringValue),[HOST,OWNER].sort());};
const results=[];
(async()=>{
 const owner=await synthetic(OWNER,ownerLiteral),host=await synthetic(HOST,'host@example.invalid'),out=await synthetic(OUT,'outsider@example.invalid');
 const friendship=[HOST,OWNER].sort().join('_'),friendPath='friendships/'+friendship;
 const row={users:[HOST,OWNER].sort(),from:HOST,status:'accepted',names:{[HOST]:'Synthetic host',[OWNER]:'Synthetic owner'}};
 await store.doc(friendPath).set(row);
 await store.doc('gate/main').set({on:false,pin:'fixture-pin-A'});
 await db.ref('gate').set({on:false,pin:'fixture-pin-A'});
 fsAbsent(await firestore(host,'deletedAccounts/'+HOST),'self FS absent');rtAbsent(await rtdb(host,'deletedAccounts/'+HOST),'self RTDB absent');
 denied(await firestore(owner,'deletedAccounts/'+HOST),'peer FS absent');denied(await rtdb(owner,'deletedAccounts/'+HOST),'peer RTDB absent');
 denied(await firestore(null,'deletedAccounts/'+HOST),'unauth FS');denied(await rtdb(null,'deletedAccounts/'+HOST),'unauth RTDB');
 accepted(await firestore(host,friendPath),'host accepted');accepted(await firestore(owner,friendPath),'owner accepted');denied(await firestore(out,friendPath),'outsider friendship');rtAbsent(await rtdb(host,'gate/probe'),'probe authorized absent when RTDB gate off');
 denied(await firestore(host,'gate/main'),'host cannot read raw FS gate');denied(await firestore(host,'gateOk/'+HOST),'host cannot read self gateOk');denied(await rtdb(host,'gate/pin'),'host cannot read raw RTDB pin');denied(await rtdb(host,'gate/ok/'+HOST),'host cannot read self RTDB ok');ok(await rtdb(host,'gate/on'),'public current RTDB gate boolean');
 results.push('self marker absence distinguished from denied peer/unauth; exact accepted friendship and RTDB gate probe positive; raw gates/receipts private');
 await store.doc('gate/main').update({on:true});
 denied(await firestore(host,friendPath),'FS gate locked');rtAbsent(await rtdb(host,'gate/probe'),'RTDB still open');accepted(await firestore(owner,friendPath),'synthetic owner email bypass FS');
 denied(await firestore(host,'gateOk/'+HOST,'PATCH',{fields:{pin:{stringValue:'wrong-fixture-pin'}}}),'wrong FS pin write');
 ok(await firestore(host,'gateOk/'+HOST,'PATCH',{fields:{pin:{stringValue:'fixture-pin-A'}}}),'correct FS self pin write');accepted(await firestore(host,friendPath),'FS acknowledged current pin');denied(await firestore(host,'gateOk/'+HOST),'self FS receipt still private');
 await db.ref('gate/on').set(true);
 denied(await rtdb(host,'gate/probe'),'RTDB gate locked');accepted(await firestore(host,friendPath),'FS remains open');
 denied(await rtdb(host,'gate/ok/'+HOST,'PUT','wrong-fixture-pin'),'wrong RTDB pin');ok(await rtdb(host,'gate/ok/'+HOST,'PUT','fixture-pin-A'),'correct RTDB self pin');rtAbsent(await rtdb(host,'gate/probe'),'RTDB acknowledged current pin');denied(await rtdb(host,'gate/ok/'+HOST),'self RTDB receipt private');
 await store.doc('gate/main').update({pin:'fixture-pin-B'});denied(await firestore(host,friendPath),'FS pin rotation stale');rtAbsent(await rtdb(host,'gate/probe'),'RTDB still open');
 await db.ref('gate/pin').set('fixture-pin-B');denied(await rtdb(host,'gate/probe'),'RTDB pin rotation stale');ok(await firestore(owner,'gate/main'),'synthetic owner can read raw FS gate');ok(await rtdb(owner,'gate/pin'),'synthetic owner can read raw RTDB pin');
 results.push('two gates independent; correct self acknowledgment restores only that store; rotation invalidates old pin; ordinary client cannot read generation/pin/receipt');
 await store.doc('gate/main').update({on:false});await db.ref('gate/on').set(false);
 await store.doc('deletedAccounts/'+HOST).set({deleted:false});
 ok(await firestore(host,'deletedAccounts/'+HOST),'present FS self marker');denied(await firestore(owner,'deletedAccounts/'+HOST),'present FS peer marker');denied(await firestore(host,friendPath),'present FS marker even false denies gate');rtAbsent(await rtdb(host,'deletedAccounts/'+HOST),'RTDB absent independently');rtAbsent(await rtdb(host,'gate/probe'),'RTDB probe independently positive');
 await store.doc('deletedAccounts/'+HOST).delete();await db.ref('deletedAccounts/'+HOST).set(false);
 const falseMarker=await rtdb(host,'deletedAccounts/'+HOST);ok(falseMarker,'present RTDB false marker');assert.equal(falseMarker.body,false);denied(await rtdb(owner,'deletedAccounts/'+HOST),'present RTDB peer marker');denied(await rtdb(host,'gate/probe'),'present RTDB false marker denies gate');fsAbsent(await firestore(host,'deletedAccounts/'+HOST),'FS absent independently');accepted(await firestore(host,friendPath),'FS independently positive');
 denied(await firestore(host,'deletedAccounts/'+HOST,'PATCH',{fields:{deleted:{booleanValue:false}}}),'client cannot write own FS marker');denied(await rtdb(host,'deletedAccounts/'+HOST,'PUT',null),'client cannot remove own RTDB marker');await db.ref('deletedAccounts/'+HOST).remove();
 results.push('both marker absences must be authoritative; any present marker denies, including false; peer marker unavailable; write denied');
 await store.doc(friendPath).update({status:'pending'});const pending=await firestore(host,friendPath);ok(pending,'pending relation readable');assert.equal(pending.body.fields.status.stringValue,'pending');
 await store.doc(friendPath).delete();const missingFriend=await firestore(host,friendPath);denied(missingFriend,'missing friendship is not authoritative accepted state');await store.doc(friendPath).set(row);
 results.push('pending and missing friendship cannot prove accepted current state');
 for(const p of ['ownerEnrollment/current','ownerEnrollmentChallenges/current','helpBrokerSessions/synthetic-session']){await store.doc(p).set({fixture:true});denied(await firestore(host,p),'private host read');denied(await firestore(owner,p),'private owner read');denied(await firestore(owner,p,'PATCH',{fields:{fixture:{booleanValue:false}}}),'private owner write');}
 results.push('server-private owner pin/challenge/session docs inaccessible to both actors; no direct rule-backed pin generation');
 await new Promise(r=>setTimeout(r,1100));await auth.revokeRefreshTokens(HOST);
 const fr=await firestore(host,friendPath),rr=await rtdb(host,'gate/probe');
 const lookup=await call('http://'+AUTH+'/identitytoolkit.googleapis.com/v1/accounts:lookup?key=fake-api-key',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({idToken:host})});assert.equal(lookup.status,400);assert.equal(lookup.body.error.message,'TOKEN_EXPIRED');
 results.push({case:'old token after Auth revoke',firestoreStatus:fr.status,rtdbStatus:rr.status,selfLookupStatus:lookup.status});
 await auth.deleteUser(OWNER);const replacement=await synthetic(REPLACEMENT,ownerLiteral);ok(await firestore(replacement,'gate/main'),'same-email synthetic new UID raw FS gate');ok(await rtdb(replacement,'gate/pin'),'same-email synthetic new UID raw RTDB pin');denied(await firestore(replacement,friendPath),'replacement not accepted participant');
 results.push('synthetic same-email replacement still passes owner-only gate read, not friendship or immutable owner pin');
 console.log(JSON.stringify({status:'PASS',exactFirestoreRuleSha:hash('firestore.rules'),exactRtdbRuleSha:hash('database.rules.json'),results},null,2));
})().finally(async()=>{db.goOffline();await store.terminate();await deleteApp(app);}).catch(e=>{console.error('PROOF FAILED',e.message);process.exitCode=1;});
