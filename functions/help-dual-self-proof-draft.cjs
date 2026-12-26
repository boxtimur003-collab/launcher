'use strict';
/** Feasibility only. Current caller self-lookup, never a peer/UID query.
 * Production cert verifier and exact existing-rule marker reads not wired. */
const {createHash}=require('node:crypto');
const DUAL_SELF_AUTHORITY_READY=false;
const deny=()=>Error('Dual self proof denied');
function abortable(value,signal){if(!signal)return Promise.resolve(value);if(signal.aborted)return Promise.reject(deny());return new Promise((resolve,reject)=>{const abort=()=>reject(deny());signal.addEventListener('abort',abort,{once:true});Promise.resolve(value).then(resolve,reject).finally(()=>signal.removeEventListener('abort',abort));});}
const uid=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(x)&&x!=='timor-worker-v1'&&!/^__.*__$/.test(x);
const safe=x=>Number.isSafeInteger(x)&&x>0;
const exact=(v,k)=>!!v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).sort().join(',')===k.slice().sort().join(',');
const hash=x=>createHash('sha256').update(x,'utf8').digest('hex');
const googleSubject=(t)=>t?.firebase?.identities?.['google.com'];
const expectedScope=s=>exact(s,['request','generation','hostUid','hostDevice','helperUid','helperDevice','target'])&&Object.values(s).every(x=>typeof x==='string'&&x.length<=128)&&s.target==='launcher-window'&&s.hostUid!==s.helperUid;
async function boundedJSON(response,limit){if(!response.ok||response.redirected||!/^application\/json(?:;|$)/i.test(response.headers.get('content-type')??''))throw deny();const reader=response.body?.getReader();if(!reader)throw deny();let count=0;const chunks=[];try{for(;;){const {done,value}=await reader.read();if(done)break;count+=value.length;if(count>limit)throw deny();chunks.push(value);}}finally{void reader.cancel().catch(()=>{});reader.releaseLock();}return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks)));}
function createDemoSelfVerifier({project,authEmulator,verifySignedClaims,readSelfMarkers,readSelfFriendship,ownerPin,clock=()=>Date.now()}){
 if(project!=='demo-own-guidance-dual-self'||authEmulator!=='127.0.0.1:9199'||process.env.FIREBASE_AUTH_EMULATOR_HOST!==authEmulator||!uid(ownerPin?.uid)||typeof ownerPin.googleSubjectSha256!=='string'||typeof verifySignedClaims!=='function'||typeof readSelfMarkers!=='function'||typeof readSelfFriendship!=='function')throw deny();
 const endpoint='http://'+authEmulator+'/identitytoolkit.googleapis.com/v1/accounts:lookup?key=fake-api-key';
 return async function verify(token,scope,signal){
  if(typeof token!=='string'||token.length>8192||!/^[A-Za-z0-9_.-]+$/.test(token)||!expectedScope(scope)||signal?.aborted)throw deny();
  const t=await abortable(verifySignedClaims(token,signal),signal),now=clock();
  if(!t||!uid(t.uid)||t.sub!==t.uid||t.aud!==project||t.iss!=='https://securetoken.google.com/'+project||t.email_verified!==true||typeof t.email!=='string'||t.timorWorker===true||t.firebase?.tenant!==undefined||!safe(t.auth_time)||!safe(t.iat)||!safe(t.exp)||t.auth_time>t.iat||t.iat*1000>now||now-t.auth_time*1000>900000||t.exp*1000<=now||!['google.com','password'].includes(t.firebase?.sign_in_provider)||![scope.hostUid,scope.helperUid].includes(t.uid)||signal?.aborted)throw deny();
  const role=t.uid===scope.helperUid?'helper':'host';if(scope.helperUid!==ownerPin.uid||role==='host'&&t.uid===ownerPin.uid)throw deny();
  // Body contains only caller's own token. Never localId/email/target selector.
  const response=await fetch(endpoint,{method:'POST',redirect:'error',credentials:'omit',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify({idToken:token}),signal});
  const body=await boundedJSON(response,32768),u=Array.isArray(body?.users)&&body.users.length===1?body.users[0]:null;
  if(!u||u.localId!==t.uid||u.email!==t.email||u.emailVerified!==true||u.disabled!==false||typeof u.validSince!=='string'||!/^\d+$/.test(u.validSince)||!safe(Number(u.validSince))||t.auth_time<Number(u.validSince)||!Array.isArray(u.providerUserInfo)||signal?.aborted)throw deny();
  // Only demo endpoint was observed to omit customAttributes for empty claims.
  // Never infer that behavior for a production endpoint; production gate stays false.
  let currentClaims={};if(Object.hasOwn(u,'customAttributes')){if(typeof u.customAttributes!=='string'||u.customAttributes.length>2048)throw deny();currentClaims=JSON.parse(u.customAttributes);if(!currentClaims||typeof currentClaims!=='object'||Array.isArray(currentClaims))throw deny();}
  if(currentClaims.timorWorker===true)throw deny();
  if(t.firebase.sign_in_provider==='google.com'||role==='helper'){
   const subject=googleSubject(t),providers=u.providerUserInfo.filter(p=>p?.providerId==='google.com');
   if(t.firebase.sign_in_provider!=='google.com'||!Array.isArray(subject)||subject.length!==1||typeof subject[0]!=='string'||providers.length!==1||providers[0].rawId!==subject[0]||role==='helper'&&hash(subject[0])!==ownerPin.googleSubjectSha256)throw deny();
  }
  const markers=await abortable(readSelfMarkers({uid:t.uid,token,signal}),signal);if(!exact(markers,['firestore','rtdb'])||markers.firestore!==false||markers.rtdb!==false||signal?.aborted)throw deny();
  const friendship=await abortable(readSelfFriendship({uid:t.uid,scope,token,signal}),signal);if(!exact(friendship,['accepted','gateOpen'])||friendship.accepted!==true||friendship.gateOpen!==true||signal?.aborted)throw deny();
  if(clock()>=t.exp*1000||clock()-t.auth_time*1000>900000)throw deny();
  return Object.freeze({uid:t.uid,role,authTime:t.auth_time,exp:t.exp,verified:true});
 };
}
// Before an offer/join can reserve or retire a scope, require a current self
// receipt and the actual signed exact device command. The real broker checks it
// again transactionally at commit; preadmission is not a sequence reservation.
function verifySignedPreadmission({data,scope,proof,device,verifyProof,clock=()=>Date.now()}){
 const now=clock(),role=proof?.role,host=role==='host',helper=role==='helper',p=data?.payload,tiles=['launcher','minecraft','java','connection'];
 if(!expectedScope(scope)||!proof?.verified||(!host&&!helper)||proof.uid!==(host?scope.hostUid:scope.helperUid)||!device||device.uid!==proof.uid||device.authTime!==proof.authTime||device.revoked!==false||device.activeRequest!==scope.request||!safe(device.expiresAt)||device.expiresAt<=now||!safe(device.lastBeat)||device.lastBeat>now||now-device.lastBeat>=5000||!exact(data,['action','op','device','generation','seq','at','payload','signature'])||data.action!=='command'||data.device!==(host?scope.hostDevice:scope.helperDevice)||data.generation!==device.generation||!safe(data.seq)||data.seq!==device.seq+1||!safe(data.at)||Math.abs(now-data.at)>10000||typeof data.signature!=='string'||!/^[A-Za-z0-9_-]{86}$/.test(data.signature)||p?.request!==scope.request||p?.generation!==scope.generation||typeof verifyProof!=='function')throw deny();
 const payloadOK=helper?data.op==='action'&&exact(p,['request','generation','tile','operation'])&&tiles.includes(p.tile)&&['highlight','choose'].includes(p.operation):data.op==='heartbeat'&&(exact(p,['request','generation'])||exact(p,['request','generation','surface'])&&exact(p.surface,['selected','marker'])&&[p.surface.selected,p.surface.marker].every(t=>t===null||tiles.includes(t)));
 if(!payloadOK||!verifyProof(device.key,['timor-help-broker/v1','command',proof.uid,data.device,data.generation,data.seq,data.at,data.op,p],data.signature))throw deny();return true;
}
function createProductionSelfVerifier(){if(!DUAL_SELF_AUTHORITY_READY)throw deny();throw deny();}
module.exports={DUAL_SELF_AUTHORITY_READY,createDemoSelfVerifier,verifySignedPreadmission,createProductionSelfVerifier};
