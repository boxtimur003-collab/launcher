'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {generateKeyPairSync,sign}=require('node:crypto');
const {makeOwnerEnrollmentFixture}=require('./owner-enrollment-draft.cjs');
const {ENROLLED_HELP_BOUNDARY_READY,makeEnrolledHelpBoundaryFixture,createProductionEnrolledHelpBoundary}=require('./enrolled-help-boundary-draft.cjs');
const {canonical,registration,command}=require('./help-broker.cjs');
const {scopedHelpFirestore,PRODUCTION_ADAPTER_READY,createProductionScopedFirebasePorts}=require('./scoped-firebase-adapter.cjs');
const {HOSTVDS_GUIDANCE_READY,makeHttpFixture,listenLoopback,startProduction}=require('./http-service-draft.cjs');
const OWNER_EMAIL='owner-bootstrap@example.invalid',OWNER='synthetic-owner',HOST='synthetic-friend',REPLACEMENT='synthetic-replacement';
function fixture(){
 let wall=1800000000000,pin=null,challenge=null,pinReads=0,pinWrites=0,afterBroker=null;
 const records=new Map(),accounts=new Map(),deleted=new Map();
 for(const [id,email,subject] of [[OWNER,OWNER_EMAIL,'google-owner'],[HOST,'friend-bootstrap@example.invalid','google-friend'],[REPLACEMENT,OWNER_EMAIL,'google-replacement']]){
   const authTime=Math.floor(wall/1000)-10;
   accounts.set(id,{uid:id,email,emailVerified:true,disabled:false,providerData:[{providerId:'google.com',uid:subject}],customClaims:{},tokensValidAfterTime:new Date((authTime-1)*1000).toISOString(),authTime,subject,provider:'google.com',revoked:false});
 }
 records.set('friendships/'+[OWNER,HOST].sort().join('_'),{status:'accepted',users:[OWNER,HOST].sort()});
 const token=id=>'token-'+id+'-fixture';
 const auth={
   async verifyIdToken(t,check){assert.equal(check,true);const a=[...accounts.values()].find(x=>token(x.uid)===t);if(!a||a.revoked)throw Error('revoked');return {uid:a.uid,sub:a.uid,email:a.email,email_verified:a.emailVerified,timorWorker:a.customClaims.timorWorker,auth_time:a.authTime,iat:Math.floor(wall/1000)-1,exp:Math.floor(wall/1000)+1800,firebase:{sign_in_provider:a.provider,identities:{'google.com':[a.subject]}}};},
   async getUser(id){const a=accounts.get(id);if(!a)throw Error('missing');return structuredClone(a);}
 };
 const deletedStatus=async id=>structuredClone(deleted.get(id)??{rtdb:false,firestore:false});
 const readPin=async()=>{pinReads++;return pin&&structuredClone(pin);};
 const enroll=makeOwnerEnrollmentFixture({ownerEmail:OWNER_EMAIL,clock:()=>wall,ports:{
  verifyIdToken:auth.verifyIdToken,getAuthUser:auth.getUser,deletedStatus,readPin,
  async issueChallenge(c){if(pin||challenge&&challenge.expiresAt>wall)throw Error('busy');challenge=structuredClone(c);return {issued:true,challenge:structuredClone(c)};},
  async consumeAndCreatePin(x){if(pin||!challenge||challenge.ownerUid!==x.pin.ownerUid||challenge.authTime!==x.authTime||challenge.googleSubjectSha256!==x.pin.googleSubjectSha256||challenge.nonceHash!==x.nonceHash||challenge.expiresAt<=wall)throw Error('conflict');pin=structuredClone(x.pin);challenge=null;pinWrites++;return {created:true,pin:structuredClone(pin)};}
 }});
 let queue=Promise.resolve();
 const firestore={
   doc:path=>({path}),runTransaction(fn){
     const job=queue.then(async()=>{const copy=new Map([...records].map(([k,v])=>[k,structuredClone(v)]));let wrote=false;
       const tx={get:async r=>{assert.equal(wrote,false,'transaction reads before writes');return{exists:copy.has(r.path),data:()=>copy.get(r.path)};},
       create:(r,v)=>{wrote=true;assert(!copy.has(r.path));copy.set(r.path,structuredClone(v));},set:(r,v,o)=>{wrote=true;copy.set(r.path,structuredClone(o?.merge?{...copy.get(r.path),...v}:v));},update:(r,v)=>{wrote=true;assert(copy.has(r.path));copy.set(r.path,structuredClone({...copy.get(r.path),...v}));},delete:r=>{wrote=true;copy.delete(r.path);}};
       const out=await fn(tx);records.clear();for(const [k,v] of copy)records.set(k,v);
       if(afterBroker){const fn=afterBroker;afterBroker=null;fn();}
       return out;});
     queue=job.catch(()=>undefined);return job;
   }
 };
 const scoped=scopedHelpFirestore(firestore,()=>wall);
 const boundary=makeEnrolledHelpBoundaryFixture({auth,firestore:scoped,serverTimestamp:()=>wall,readPin,deletedStatus,ownerEmail:OWNER_EMAIL,clock:()=>wall});
 async function invoke(id,data){wall+=50;return (await boundary.call(token(id),{data})).result;}
 async function device(id,via=invoke){
  const pair=generateKeyPairSync('ec',{namedCurve:'prime256v1'}),j=pair.publicKey.export({format:'jwk'}),key={kty:j.kty,crv:j.crv,x:j.x,y:j.y};
  const proof=body=>sign('sha256',Buffer.from(canonical(body)),{key:pair.privateKey,dsaEncoding:'ieee-p1363'}).toString('base64url');
  const c=await via(id,{action:'issueDevice',publicKey:key});const d=await via(id,{action:'registerDevice',challenge:c.challenge,signature:proof(registration(id,c.challenge,c.nonce,key))});let seq=0;
  return {d,async call(op,payload={},override={}){const at=wall+50,next=seq+1,data={action:'command',op,device:d.device,generation:d.generation,seq:next,at,payload,signature:proof(command(id,d.device,d.generation,next,at,op,payload)),...override};const out=await via(id,data);seq=next;return out;}};
 }
 async function bind(){const pending=await enroll.call('Bearer '+token(OWNER),{action:'begin'});assert.equal(pending.status,'confirm-required');assert.deepEqual(await enroll.call('Bearer '+token(OWNER),{action:'confirm-owner-enrollment',challenge:pending.challenge}),{status:'enrolled'});assert.equal(pin.ownerUid,OWNER);}
 async function active(){
   const host=await device(HOST),helper=await device(OWNER);assert.equal(host.d.ownerUid,OWNER);assert.equal(helper.d.ownerUid,OWNER);
   await helper.call('current');const pending=await host.call('request',{ownerUid:host.d.ownerUid});const scope=pending.scope,p={request:scope.request,generation:scope.generation};
   assert.equal(pending.phase,'requested');assert.equal((await helper.call('accept',p)).phase,'helper-accepted');
   return {host,helper,p,scope};
 }
 return {accounts,records,deleted,enroll,boundary,auth,token,clock:()=>wall,scoped,invoke,device,bind,active,state:()=>({pin,pinReads,pinWrites}),changePin:x=>{pin=x;},after:x=>{afterBroker=x;},advance:n=>{wall+=n;}};
}
test('production composition remains disabled and no pin means no help device registration',async()=>{
 assert.equal(ENROLLED_HELP_BOUNDARY_READY,false);assert.throws(createProductionEnrolledHelpBoundary);
 const f=fixture();await assert.rejects(f.device(HOST));await assert.rejects(f.device(OWNER));assert.equal(f.records.size,1);assert.equal(f.state().pinWrites,0);
});
test('self enrolled UID comes only from verified owner; exact signed broker separately requires host consent and bounds semantic hints',async()=>{
 const f=fixture();await f.bind();assert.equal(f.state().pinWrites,1);
 const {host,helper,p}=await f.active();
 // Owner acceptance is not permission to send actions.
 await assert.rejects(helper.call('action',{...p,tile:'java',operation:'highlight'}));
 await assert.rejects(helper.call('consent',p));assert.equal((await host.call('consent',p)).phase,'active');
 await assert.rejects(helper.call('action',{...p,tile:'desktop',operation:'choose'}));
 await assert.rejects(helper.call('action',{...p,tile:'java',operation:'highlight',pixels:'fake'}));
 assert.equal((await helper.call('action',{...p,tile:'java',operation:'highlight'})).phase,'active');
 const got=await host.call('heartbeat',p);assert.equal(got.action.tile,'java');assert.equal((await host.call('read',p)).action,undefined);
 assert.equal((await host.call('stop',p)).ok,true);const ended=await helper.call('action',{...p,tile:'java',operation:'highlight'});assert.equal(ended.ended,true);assert.equal(ended.action,undefined);
});
test('same-email replacement, password owner, wrong Google subject, worker or malformed pin cannot register',async()=>{
 const f=fixture();await f.bind();await assert.rejects(f.device(REPLACEMENT));
 const a=f.accounts.get(OWNER);a.provider='password';await assert.rejects(f.device(OWNER));a.provider='google.com';a.subject='wrong-subject';await assert.rejects(f.device(OWNER));a.subject='google-owner';a.customClaims.timorWorker=true;await assert.rejects(f.device(OWNER));delete a.customClaims.timorWorker;
 f.changePin({ownerUid:OWNER});await assert.rejects(f.device(HOST));
});
test('peer owner Google subject drift after consent ends actual broker session before queued hint delivered',async()=>{
 const f=fixture();await f.bind();const {host,helper,p,scope}=await f.active();await host.call('consent',p);await helper.call('action',{...p,tile:'java',operation:'highlight'});
 f.accounts.get(OWNER).providerData[0].uid='changed-google-subject';
 const out=await host.call('heartbeat',p);assert.equal(out.ended,true);assert.equal(out.action,undefined);
 const row=f.records.get('helpBrokerSessions/'+scope.request);assert.equal(row.phase,'ended');assert.equal(row.pendingAction,null);assert.equal(row.surface,null);
});
test('pin/actor change during broker transaction suppresses response; no retry or false success',async()=>{
 const f=fixture();await f.bind();const {host,helper,p}=await f.active();await host.call('consent',p);
 f.after(()=>f.changePin({...f.state().pin,createdAt:f.state().pin.createdAt+1}));
 await assert.rejects(helper.call('action',{...p,tile:'java',operation:'highlight'}));
});
test('ordinary peer deletion and owner token revocation deny subsequent scoped actions',async()=>{
 const f=fixture();await f.bind();const {host,helper,p,scope}=await f.active();await host.call('consent',p);
 f.deleted.set(HOST,{firestore:false,rtdb:true});const out=await helper.call('action',{...p,tile:'java',operation:'highlight'});assert.equal(out.ended,true);assert.equal(f.records.get('helpBrokerSessions/'+scope.request).pendingAction,null);
 f.accounts.get(OWNER).revoked=true;await assert.rejects(helper.call('current'));assert.equal(f.state().pinWrites,1);
});

test('scoped Firestore adapter denies arbitrary collections, forged refs, deletion writes, pin overwrite, arbitrary notices',async()=>{
 const f=fixture();assert.equal(PRODUCTION_ADAPTER_READY,false);assert.throws(createProductionScopedFirebasePorts);
 for(const p of ['users/'+HOST,'ownerEnrollment/current','ownerEnrollmentChallenges/current','helpBrokerRate','chats/'+HOST+'/messages/arbitrary','tunnel/'+HOST])assert.throws(()=>f.scoped.doc(p));
 await assert.rejects(f.scoped.runTransaction(tx=>tx.set(f.scoped.doc('deletedAccounts/'+HOST),{bad:true})));
 await assert.rejects(f.scoped.runTransaction(tx=>tx.get({path:'deletedAccounts/'+HOST,kind:'read-only'})));
 const chat=[HOST,OWNER].sort().join('_'),notice=f.scoped.doc('chats/'+chat+'/messages/help-'+'a'.repeat(32));
 await assert.rejects(f.scoped.runTransaction(tx=>tx.create(notice,{from:HOST,text:'arbitrary',at:1})));
 assert(!f.records.has(notice.path));
});
test('actual loopback HTTP service exact routes/origin/token/body; self-enrollment and signed broker command through same scoped transport',async()=>{
 assert.equal(HOSTVDS_GUIDANCE_READY,false);await assert.rejects(startProduction());
 const f=fixture(),origin='https://owner-guidance.example.invalid',server=makeHttpFixture({auth:f.auth,enrollment:f.enroll,guidance:f.boundary,allowedOrigin:origin,clock:f.clock});
 const addr=await listenLoopback(server,0,true);assert.equal(addr.address,'127.0.0.1');
 const request=async(route,data,opts={})=>{
  const res=await fetch('http://127.0.0.1:'+addr.port+route,{method:opts.method||'POST',headers:{Origin:opts.origin??origin,'Content-Type':'application/json',...(opts.noToken?{}:{Authorization:'Bearer '+f.token(opts.uid??OWNER)})},body:JSON.stringify({data}),signal:AbortSignal.timeout(3000)});
  return {status:res.status,json:await res.json(),origin:res.headers.get('access-control-allow-origin')};
 };
 try{
  assert.equal((await request('/v1/owner-enrollment',{action:'begin'},{origin:'https://wrong.example.invalid'})).status,403);
  assert.equal((await request('/unknown',{action:'begin'})).status,403);
  assert.equal((await request('/v1/owner-enrollment',{action:'begin'},{noToken:true})).status,403);
  assert.equal((await request('/v1/owner-enrollment',{action:'begin',uid:HOST})).status,403);
  assert.equal((await request('/v1/owner-enrollment',{action:'begin'},{uid:HOST})).status,403);
  assert.equal((await request('/v1/owner-enrollment',{action:'begin',large:'x'.repeat(5000)})).status,413);
  const c=await request('/v1/owner-enrollment',{action:'begin'});assert.equal(c.status,200);assert.equal(c.origin,origin);assert.equal(c.json.result.status,'confirm-required');
  const bound=await request('/v1/owner-enrollment',{action:'confirm-owner-enrollment',challenge:c.json.result.challenge});assert.deepEqual(bound.json,{result:{status:'enrolled'}});
  const pair=generateKeyPairSync('ec',{namedCurve:'prime256v1'}),j=pair.publicKey.export({format:'jwk'}),key={kty:j.kty,crv:j.crv,x:j.x,y:j.y};
  const proof=body=>sign('sha256',Buffer.from(canonical(body)),{key:pair.privateKey,dsaEncoding:'ieee-p1363'}).toString('base64url');
  const reg=await request('/v1/help-broker',{action:'issueDevice',publicKey:key});assert.equal(reg.status,200);
  const {challenge,nonce}=reg.json.result;
  const device=await request('/v1/help-broker',{action:'registerDevice',challenge,signature:proof(registration(OWNER,challenge,nonce,key))});assert.equal(device.status,200);
  const d=device.json.result;assert.equal(d.ownerUid,OWNER);
  const at=f.clock(),seq=1,payload={};
  const commandResult=await request('/v1/help-broker',{action:'command',op:'current',device:d.device,generation:d.generation,seq,at,payload,signature:proof(command(OWNER,d.device,d.generation,seq,at,'current',payload))});
  assert.equal(commandResult.status,200);assert.deepEqual(commandResult.json,{result:{none:true}});
 }finally{server.closeAllConnections();await new Promise(r=>server.close(r));}
});
test('actual signed HostVDS broker over loopback HTTP sustains 240 host/60 owner heartbeats across synthetic 60s then exact one-second hint and STOP',async()=>{
 const f=fixture(),origin='https://owner-guidance.example.invalid';await f.bind();
 const server=makeHttpFixture({auth:f.auth,enrollment:f.enroll,guidance:f.boundary,allowedOrigin:origin,clock:f.clock}),addr=await listenLoopback(server,0,true),url='http://127.0.0.1:'+addr.port+'/v1/help-broker';
 const via=async(id,data)=>{f.advance(50);const response=await fetch(url,{method:'POST',headers:{Origin:origin,'Content-Type':'application/json',Authorization:'Bearer '+f.token(id)},body:JSON.stringify({data})});const r=await response.json();assert.equal(response.status,200,JSON.stringify(r));return r.result;};
 try{
  const host=await f.device(HOST,via),helper=await f.device(OWNER,via);await helper.call('current');const pending=await host.call('request',{ownerUid:OWNER}),scope=pending.scope,p={request:scope.request,generation:scope.generation};await helper.call('accept',p);await host.call('consent',p);
  const started=f.clock();
  for(let i=0;i<240;i++){const target=started+(i+1)*250;assert.ok(target-f.clock()>=50);f.advance(target-f.clock()-50);const h=await host.call('heartbeat',{...p,surface:{selected:null,marker:null}});assert.equal(h.phase,'active');if(i%4===0){const o=await helper.call('heartbeat',p);assert.equal(o.phase,'active');}}
  assert.equal(f.clock()-started,60000);
  assert.equal((await helper.call('action',{...p,tile:'java',operation:'highlight'})).phase,'active');const hit=await host.call('heartbeat',{...p,surface:{selected:null,marker:null}});assert.equal(hit.action.tile,'java');assert.equal(hit.action.expiresAt-hit.action.at,1000);assert.equal((await host.call('stop',p)).ok,true);assert.equal(f.records.get('helpBrokerSessions/'+scope.request).phase,'ended');
 }finally{server.closeAllConnections();await new Promise(r=>server.close(r));}
});
