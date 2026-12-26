'use strict';
/** Narrow source-only Admin adapter. Code scopes calls; Firebase IAM may be
 * broader and Admin SDK bypasses client rules. No production initialization
 * unless independently reviewed hard gates are changed; no list/query APIs. */
const assert=require('node:assert/strict');
const PRODUCTION_ADAPTER_READY=false;
const PROJECT='launcher-timor';
const DATABASE_URL='https://launcher-timor-default-rtdb.asia-southeast1.firebasedatabase.app';
const DEMO_PROJECT='demo-timor-owner-enroll';
const DEMO_AUTH='127.0.0.1:9193',DEMO_FS='127.0.0.1:8097',DEMO_DB='127.0.0.1:9037';
const uid=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(v)&&v!=='timor-worker-v1'&&!/^__.*__$/.test(v);
const id=v=>typeof v==='string'&&/^[a-f0-9]{32}$/.test(v);
const reject=()=>Error('Scoped Firebase authority unavailable');
const snapshot=s=>s.exists?s.data():null;
const REF=Symbol('private ref');
function helpPath(path){
 if(typeof path!=='string'||path.length>500)throw reject();
 const p=path.split('/');
 if(p.length===2){
  if(['helpBrokerDevices','helpBrokerSessions','helpBrokerChallenges'].includes(p[0])&&id(p[1]))return p[0];
  if(p[0]==='helpBrokerRate'&&uid(p[1]))return p[0];
  if(p[0]==='helpBrokerOwner'&&p[1]==='current')return p[0];
  if(['deletedAccounts','gateOk'].includes(p[0])&&uid(p[1]))return 'read-only';
  if(p[0]==='gate'&&p[1]==='main')return 'read-only';
  if(p[0]==='friendships'&&p[1].length<=257&&/^[A-Za-z0-9_-]+$/.test(p[1]))return 'read-only';
 }
 if(p.length===4&&p[0]==='chats'&&p[1].length<=257&&/^[A-Za-z0-9_-]+$/.test(p[1])&&p[2]==='messages'&&/^help-[a-f0-9]{32}$/.test(p[3]))return 'fixed-notice';
 throw reject();
}
const NOTICE='Запрашивает у вас помощь в окне лаунчера. Откройте раздел помощи; доступ пока не предоставлен.';
function scopedHelpFirestore(firestore,serverTimestamp){
 const refs=new WeakSet();
 function doc(path){const kind=helpPath(path);const r=Object.freeze({[REF]:true,path,kind});refs.add(r);return r;}
 function raw(r){if(!r||!refs.has(r)||helpPath(r.path)!==r.kind)throw reject();return firestore.doc(r.path);}
 function write(tx,method,r,value,options){
  const rr=raw(r);
  if(r.kind==='read-only')throw reject();
  if(r.kind==='fixed-notice'){
   if(method!=='create'||!value||Object.keys(value).sort().join(',')!=='at,from,text'||!uid(value.from)||value.text!==NOTICE)throw reject();
   // Force exact timestamp sentinel; never persist caller-supplied arbitrary data.
   return tx.create(rr,{from:value.from,text:NOTICE,at:serverTimestamp()});
  }
  if(method==='delete'){if(r.kind!=='helpBrokerChallenges')throw reject();return tx.delete(rr);}
  if(method==='create'&&!['helpBrokerDevices','helpBrokerSessions','helpBrokerChallenges'].includes(r.kind))throw reject();
  if(method==='update'&&!['helpBrokerDevices','helpBrokerSessions'].includes(r.kind))throw reject();
  if(method==='set'&&!['helpBrokerRate','helpBrokerOwner','helpBrokerSessions'].includes(r.kind))throw reject();
  return options===undefined?tx[method](rr,value):tx[method](rr,value,options);
 }
 return Object.freeze({doc,runTransaction:fn=>firestore.runTransaction(tx=>fn(Object.freeze({
  get:r=>{if(r.kind==='fixed-notice')throw reject();return tx.get(raw(r));},
  create:(r,v)=>write(tx,'create',r,v),set:(r,v,o)=>write(tx,'set',r,v,o),update:(r,v)=>write(tx,'update',r,v),delete:r=>write(tx,'delete',r)
 })))});
}
function makePorts({auth,firestore,db,serverTimestamp,clock=()=>Date.now()}){
 if(!auth||!firestore||!db||typeof serverTimestamp!=='function')throw reject();
 const pinRef=firestore.doc('ownerEnrollment/current'),challengeRef=firestore.doc('ownerEnrollmentChallenges/current');
 const delRef=who=>{if(!uid(who))throw reject();return firestore.doc('deletedAccounts/'+who);};
 const authPort=Object.freeze({
  verifyIdToken:(token,check)=>{if(check!==true||typeof token!=='string'||token.length>8192)throw reject();return auth.verifyIdToken(token,true);},
  getUser:who=>{if(!uid(who))throw reject();return auth.getUser(who);}
 });
 const deletedStatus=async who=>{if(!uid(who))throw reject();const [f,r]=await Promise.all([delRef(who).get(),db.ref('deletedAccounts/'+who).get()]);return {firestore:f.exists,rtdb:r.exists()};};
 const readPin=async()=>snapshot(await pinRef.get());
 const enrollmentPorts=Object.freeze({
  verifyIdToken:authPort.verifyIdToken,getAuthUser:authPort.getUser,deletedStatus,readPin,
  issueChallenge(c){if(!uid(c?.ownerUid))throw reject();return firestore.runTransaction(async tx=>{
   const [pin,old,deleted]=await Promise.all([tx.get(pinRef),tx.get(challengeRef),tx.get(delRef(c.ownerUid))]);
   const prior=snapshot(old),now=clock();
   if(pin.exists||deleted.exists||now<c.issuedAt||now>=c.expiresAt||prior&&(!Number.isSafeInteger(prior.expiresAt)||prior.expiresAt>now))throw reject();
   if(old.exists)tx.set(challengeRef,c);else tx.create(challengeRef,c);
   return {issued:true,challenge:c};
  });},
  consumeAndCreatePin(x){if(!uid(x?.pin?.ownerUid))throw reject();return firestore.runTransaction(async tx=>{
   const [pin,challenge,deleted]=await Promise.all([tx.get(pinRef),tx.get(challengeRef),tx.get(delRef(x.pin.ownerUid))]);
   const c=snapshot(challenge),now=clock();
   if(pin.exists||deleted.exists||!c||c.v!==1||c.ownerUid!==x.pin.ownerUid||c.googleSubjectSha256!==x.pin.googleSubjectSha256||c.authTime!==x.authTime||c.nonceHash!==x.nonceHash||
      !Number.isSafeInteger(c.issuedAt)||!Number.isSafeInteger(c.expiresAt)||c.expiresAt-c.issuedAt>60000||now<c.issuedAt||x.now<c.issuedAt||x.now>now||now>=c.expiresAt)throw reject();
   tx.create(pinRef,x.pin);tx.delete(challengeRef);return {created:true,pin:x.pin};
  });}
 });
 return Object.freeze({enrollmentPorts,helpPorts:Object.freeze({auth:authPort,firestore:scopedHelpFirestore(firestore,serverTimestamp),serverTimestamp,readPin,deletedStatus,clock})});
}
function makeDemoScopedFirebasePorts({app,auth,firestore,db,serverTimestamp,clock}){
 assert.equal(app?.options?.projectId,DEMO_PROJECT);assert.equal(app.options.databaseURL,'https://'+DEMO_PROJECT+'-default-rtdb.firebaseio.com');
 assert.equal(process.env.FIREBASE_AUTH_EMULATOR_HOST,DEMO_AUTH);assert.equal(process.env.FIRESTORE_EMULATOR_HOST,DEMO_FS);assert.equal(process.env.FIREBASE_DATABASE_EMULATOR_HOST,DEMO_DB);
 assert.equal(auth.app,app);assert.equal(db.app,app);assert.equal(firestore.projectId,DEMO_PROJECT);
 return makePorts({auth,firestore,db,serverTimestamp,clock});
}
function createProductionScopedFirebasePorts(){
 if(!PRODUCTION_ADAPTER_READY)throw reject();
 // Explicit fixed project/instance only; no ADC access until independently
 // reviewed build enables this gate. No credential file in package.
 if(process.env.FIREBASE_AUTH_EMULATOR_HOST||process.env.FIRESTORE_EMULATOR_HOST||process.env.FIREBASE_DATABASE_EMULATOR_HOST)throw reject();
 const {initializeApp,applicationDefault}=require('firebase-admin/app');
 const {getAuth}=require('firebase-admin/auth'),{getFirestore,FieldValue}=require('firebase-admin/firestore'),{getDatabase}=require('firebase-admin/database');
 const app=initializeApp({credential:applicationDefault(),projectId:PROJECT,databaseURL:DATABASE_URL});
 return makePorts({auth:getAuth(app),firestore:getFirestore(app),db:getDatabase(app),serverTimestamp:()=>FieldValue.serverTimestamp()});
}
module.exports={PRODUCTION_ADAPTER_READY,PROJECT,DATABASE_URL,DEMO_PROJECT,DEMO_AUTH,DEMO_FS,DEMO_DB,scopedHelpFirestore,makeDemoScopedFirebasePorts,createProductionScopedFirebasePorts};
