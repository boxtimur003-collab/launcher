'use strict';
const assert=require('node:assert/strict');
const {generateKeyPairSync,sign}=require('node:crypto');
const {initializeApp,deleteApp}=require('firebase-admin/app');const {getAuth}=require('firebase-admin/auth');const {getFirestore,FieldValue}=require('firebase-admin/firestore');const {getDatabase}=require('firebase-admin/database');
const {DEMO_PROJECT:PROJECT,DEMO_AUTH:AUTH,DEMO_FS:FS,DEMO_DB:DB,makeDemoScopedFirebasePorts}=require('./scoped-firebase-adapter.cjs');
const {makeOwnerEnrollmentFixture}=require('./owner-enrollment-draft.cjs');
const {makeHttpFixture,listenLoopback}=require('./http-service-draft.cjs');
const {makeEnrolledHelpBoundaryFixture,ENROLLED_HELP_BOUNDARY_READY}=require('./enrolled-help-boundary-draft.cjs');
const {canonical,registration,command}=require('./help-broker.cjs');
if(process.env.FIREBASE_AUTH_EMULATOR_HOST!==AUTH||process.env.FIRESTORE_EMULATOR_HOST!==FS||process.env.FIREBASE_DATABASE_EMULATOR_HOST!==DB||!PROJECT.startsWith('demo-'))throw Error('Local emulators only');
const app=initializeApp({projectId:PROJECT,databaseURL:'https://'+PROJECT+'-default-rtdb.firebaseio.com'}),auth=getAuth(app),fs=getFirestore(app),db=getDatabase(app);
const OWNER='synthetic-initial-owner',HOST='synthetic-guidance-friend',HOST2='synthetic-guidance-friend-two',EMAIL='owner-bootstrap@example.invalid';
let wall=Date.now();const clock=()=>wall;
const ports=makeDemoScopedFirebasePorts({app,auth,firestore:fs,db,serverTimestamp:()=>FieldValue.serverTimestamp(),clock});
const enroll=makeOwnerEnrollmentFixture({ownerEmail:EMAIL,ports:ports.enrollmentPorts,clock});
const boundary=makeEnrolledHelpBoundaryFixture({...ports.helpPorts,ownerEmail:EMAIL});
const origin='https://owner-guidance.example.invalid';
const server=makeHttpFixture({auth:ports.helpPorts.auth,enrollment:enroll,guidance:boundary,allowedOrigin:origin,clock});
let httpPort=0;
async function rawRequest(route,token,data,opts={}){
 return fetch('http://127.0.0.1:'+httpPort+route,{method:'POST',headers:{Origin:opts.origin??origin,...(opts.noToken?{}:{Authorization:'Bearer '+token}),'Content-Type':'application/json'},body:JSON.stringify({data}),signal:AbortSignal.timeout(10000)});
}
async function request(route,token,data){
 const r=await rawRequest(route,token,data);if(!r.ok)throw Error('fixture route rejected');
 const b=await r.json();assert(Object.hasOwn(b,'result'));return b.result;
}
async function status(route,token,data,opts={}){const r=await rawRequest(route,token,data,opts);await r.arrayBuffer();return r.status;}
const delay=ms=>new Promise(r=>setTimeout(r,ms));
async function importUser(who,email){const result=await auth.importUsers([{uid:who,email,emailVerified:true,providerData:[{uid:'google-'+who,providerId:'google.com',email}]}]);assert.equal(result.failureCount,0);}
async function signGoogle(who,email){const r=await fetch('http://'+AUTH+'/identitytoolkit.googleapis.com/v1/accounts:signInWithIdp?key=fake-api-key',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({requestUri:'http://localhost',postBody:new URLSearchParams({providerId:'google.com',id_token:JSON.stringify({sub:'google-'+who,email,email_verified:true})}).toString(),returnSecureToken:true}),signal:AbortSignal.timeout(6000)});assert.equal(r.status,200);const body=await r.json();assert.equal(body.localId,who);wall=Math.max(wall,Date.now());return body.idToken;}
async function invoke(token,data){wall+=50;return request('/v1/help-broker',token,data);}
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
async function directDB(token,path,value){const url=new URL('http://'+DB+'/'+path+'.json');url.searchParams.set('ns',PROJECT+'-default-rtdb');url.searchParams.set('auth',token);const r=await fetch(url,{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify(value),signal:AbortSignal.timeout(6000)});await r.arrayBuffer();return r.status;}
(async()=>{
 assert.equal(ENROLLED_HELP_BOUNDARY_READY,false);const addr=await listenLoopback(server,0,true);assert.equal(addr.address,'127.0.0.1');httpPort=addr.port;await importUser(OWNER,EMAIL);await importUser(HOST,'friend-guidance@example.invalid');await importUser(HOST2,'friend-two-guidance@example.invalid');
 for(const host of [HOST,HOST2])await fs.doc('friendships/'+[OWNER,host].sort().join('_')).set({status:'accepted',users:[OWNER,host].sort()});
 let ownerToken=await signGoogle(OWNER,EMAIL),hostToken=await signGoogle(HOST,'friend-guidance@example.invalid');
 assert.equal((await fs.doc('ownerEnrollment/current').get()).exists,false);await assert.rejects(device(HOST,hostToken));await assert.rejects(device(OWNER,ownerToken));
 assert.equal(await status('/v1/owner-enrollment',ownerToken,{action:'begin'},{origin:'https://wrong.example.invalid'}),403);
 assert.equal(await status('/other',ownerToken,{action:'begin'}),403);
 assert.equal(await status('/v1/owner-enrollment',ownerToken,{action:'begin'},{noToken:true}),403);
 assert.equal(await status('/v1/owner-enrollment',ownerToken,{action:'begin',oversize:'x'.repeat(5000)}),413);
 assert.equal(await status('/v1/owner-enrollment',hostToken,{action:'begin'}),403);
 assert.equal(await status('/v1/owner-enrollment',ownerToken,{action:'begin',uid:HOST}),403);
 const challenge=await request('/v1/owner-enrollment',ownerToken,{action:'begin'});
 const confirms=await Promise.allSettled([request('/v1/owner-enrollment',ownerToken,{action:'confirm-owner-enrollment',challenge:challenge.challenge}),request('/v1/owner-enrollment',ownerToken,{action:'confirm-owner-enrollment',challenge:challenge.challenge})]);
 assert.equal(confirms.filter(v=>v.status==='fulfilled').length,1);assert.deepEqual(confirms.find(v=>v.status==='fulfilled').value,{status:'enrolled'});
 assert.equal(await status('/v1/owner-enrollment',ownerToken,{action:'confirm-owner-enrollment',challenge:challenge.challenge}),403);
 assert.deepEqual(await request('/v1/owner-enrollment',ownerToken,{action:'begin'}),{status:'already-enrolled'});
 assert.equal(await status('/v1/owner-enrollment',ownerToken,{action:'begin'}),429);
 const pin=(await fs.doc('ownerEnrollment/current').get()).data();assert.equal(pin.ownerUid,OWNER);
 assert.notEqual(await directFS(ownerToken,'ownerEnrollment/current'),200);assert.notEqual(await directDB(ownerToken,'ownerEnrollment/current',{ownerUid:HOST}),200);assert.notEqual(await directFS(ownerToken,'ownerEnrollment/current','PATCH',{fields:{ownerUid:{stringValue:HOST}}}),200);
 let p=await active(HOST,hostToken,ownerToken);
 assert.notEqual(await directFS(ownerToken,'helpBrokerSessions/'+p.scope.request),200);
 await assert.rejects(p.helper.call('action',{...p.p,tile:'desktop',operation:'choose'}));await assert.rejects(p.helper.call('action',{...p.p,tile:'java',operation:'highlight',pixels:'fake'}));
 await p.helper.call('action',{...p.p,tile:'java',operation:'highlight'});const hint=await p.host.call('heartbeat',p.p);assert.equal(hint.action.tile,'java');assert.equal((await p.host.call('read',p.p)).action,undefined);
 assert.equal((await p.host.call('stop',p.p)).ok,true);const ended=await p.helper.call('action',{...p.p,tile:'connection',operation:'choose'});assert.equal(ended.ended,true);assert.equal(ended.action,undefined);
 let row=(await fs.doc('helpBrokerSessions/'+p.scope.request).get()).data();assert.equal(row.phase,'ended');assert.equal(row.pendingAction,null);
 // New session after bounded request/device rate windows: actual owner token revoke clears queued hint.
 wall+=31000;p=await active(HOST,hostToken,ownerToken);
 await p.helper.call('action',{...p.p,tile:'connection',operation:'choose'});await delay(1100);await auth.revokeRefreshTokens(OWNER);
 const revoke=await p.host.call('heartbeat',p.p);assert.equal(revoke.ended,true);assert.equal(revoke.action,undefined);
 row=(await fs.doc('helpBrokerSessions/'+p.scope.request).get()).data();assert.equal(row.phase,'ended');assert.equal(row.pendingAction,null);await assert.rejects(p.helper.call('current'));
 // New actual Google auth on same immutable owner; independent host session.
 wall+=12000;ownerToken=await signGoogle(OWNER,EMAIL);hostToken=await signGoogle(HOST2,'friend-two-guidance@example.invalid');p=await active(HOST2,hostToken,ownerToken);
 await p.helper.call('action',{...p.p,tile:'java',operation:'highlight'});await db.ref('deletedAccounts/'+HOST2).set(true);
 const blocked=await p.helper.call('heartbeat',p.p);assert.equal(blocked.ended,true);assert.equal(blocked.action,undefined);
 row=(await fs.doc('helpBrokerSessions/'+p.scope.request).get()).data();assert.equal(row.phase,'ended');assert.equal(row.pendingAction,null);
 assert.deepEqual((await fs.doc('ownerEnrollment/current').get()).data(),pin);
 console.log('ACTUAL local HTTP + scoped Admin Auth/Firestore/RTDB composition: immutable self pin, exact signed own guidance, separate consent, exact route/origin/body/rate denials, concurrent one-pin CAS, private client rules, one-shot hints/STOP, revoked owner and deleted peer end actual transactional session; no live access/physical consent/native control.');
})().finally(async()=>{server.closeAllConnections();if(server.listening)await new Promise(r=>server.close(r));await fs.terminate();await deleteApp(app);}).catch(e=>{console.error('PROOF FAILED',e.stack);process.exitCode=1;});
