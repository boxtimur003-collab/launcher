'use strict';
/** Source-only owner self-enrollment. No Firebase initialization, callable, route,
 * native token access or production binding. Existing verified Google owner email
 * is the initial trust root; the UID comes only from the user's verified token.
 * The permanent pin itself never grants a capability. */
const {randomBytes,createHash,timingSafeEqual}=require('node:crypto');
const OWNER_ENROLLMENT_READY=false;
const OWNER_EMAIL='boxtimur003@gmail.com';
const AUTH_MAX_MS=300000,CHALLENGE_MS=60000;
const denied=()=>Error('owner-enrollment-unavailable');
const uid=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(v)&&v!=='timor-worker-v1'&&!/^__.*__$/.test(v);
const time=v=>Number.isSafeInteger(v)&&v>0&&v<=Math.floor(Number.MAX_SAFE_INTEGER/1000);
const hex=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const nonce=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const digest=v=>createHash('sha256').update(v,'utf8').digest('hex');
const own=(v,k)=>{if(!v||typeof v!=='object')return undefined;const d=Object.getOwnPropertyDescriptor(v,k);return d&&Object.hasOwn(d,'value')?d.value:undefined;};
const exact=(v,ks)=>!!v&&typeof v==='object'&&!Array.isArray(v)&&[Object.prototype,null].includes(Object.getPrototypeOf(v))&&Reflect.ownKeys(v).length===ks.length&&ks.every(k=>Object.hasOwn(v,k)&&Object.getOwnPropertyDescriptor(v,k).enumerable&&Object.hasOwn(Object.getOwnPropertyDescriptor(v,k),'value'));
const subjectOk=s=>typeof s==='string'&&s.length>0&&s.length<=512&&!/[\x00-\x1f\x7f]/.test(s);
const eqHex=(a,b)=>hex(a)&&hex(b)&&timingSafeEqual(Buffer.from(a,'hex'),Buffer.from(b,'hex'));
const pinShape=p=>exact(p,['v','ownerUid','googleSubjectSha256','createdAt'])&&p.v===1&&uid(p.ownerUid)&&hex(p.googleSubjectSha256)&&Number.isSafeInteger(p.createdAt)&&p.createdAt>0;
const same=(a,b)=>a.uid===b.uid&&a.authTime===b.authTime&&a.googleSubjectSha256===b.googleSubjectSha256;
const pinMatches=(p,a)=>pinShape(p)&&p.ownerUid===a.uid&&eqHex(p.googleSubjectSha256,a.googleSubjectSha256);
function checkedPin(p){if(p===null)return null;if(!pinShape(p))throw denied();return Object.freeze({...p});}
function checkedChallenge(c){
 if(!exact(c,['v','ownerUid','googleSubjectSha256','authTime','nonceHash','issuedAt','expiresAt'])||c.v!==1||!uid(c.ownerUid)||!hex(c.googleSubjectSha256)||!time(c.authTime)||!hex(c.nonceHash)||!Number.isSafeInteger(c.issuedAt)||!Number.isSafeInteger(c.expiresAt)||c.issuedAt<=0||c.expiresAt<=c.issuedAt||c.expiresAt-c.issuedAt>CHALLENGE_MS)throw denied();
 return Object.freeze({...c});
}
function sameFields(a,b){return !!a&&Object.keys(b).every(k=>a[k]===b[k]);}
function makeBoundary({ownerEmail,ports,clock}){
 if(typeof ownerEmail!=='string'||!ports||['verifyIdToken','getAuthUser','deletedStatus','readPin','issueChallenge','consumeAndCreatePin'].some(k=>typeof ports[k]!=='function')||typeof clock!=='function')throw denied();
 const now=()=>{const v=clock();if(!Number.isSafeInteger(v)||v<=0)throw denied();return v;};
 async function actor(bearer){
  if(typeof bearer!=='string'||bearer.length>8192||!/^Bearer [A-Za-z0-9_.-]+$/.test(bearer))throw denied();
  const t=await ports.verifyIdToken(bearer.slice(7),true);
  const who=own(t,'uid'),sub=own(t,'sub'),authTime=own(t,'auth_time'),iat=own(t,'iat'),exp=own(t,'exp'),fb=own(t,'firebase'),identities=own(fb,'identities'),google=own(identities,'google.com');
  let at=now();
  if(!uid(who)||sub!==who||own(t,'email')!==ownerEmail||own(t,'email_verified')!==true||own(t,'timorWorker')===true||own(fb,'sign_in_provider')!=='google.com'||!Array.isArray(google)||google.length!==1||!subjectOk(google[0])||!time(authTime)||!time(iat)||!time(exp)||authTime>iat||iat*1000>at||now()-authTime*1000>AUTH_MAX_MS||exp<=iat||exp*1000<=at)throw denied();
  // Exactly one server-verified self Auth record, never get/list arbitrary targets.
  const u=await ports.getAuthUser(who),pd=own(u,'providerData'),claims=own(u,'customClaims');
  const providers=Array.isArray(pd)?pd.filter(p=>own(p,'providerId')==='google.com'):[];
  const validAfter=Date.parse(own(u,'tokensValidAfterTime')??'');
  if(own(u,'uid')!==who||own(u,'email')!==ownerEmail||own(u,'emailVerified')!==true||own(u,'disabled')!==false||own(claims,'timorWorker')===true||providers.length!==1||own(providers[0],'uid')!==google[0]||!Number.isFinite(validAfter)||authTime*1000<validAfter)throw denied();
  const d=await ports.deletedStatus(who);
  if(!exact(d,['firestore','rtdb'])||d.firestore!==false||d.rtdb!==false)throw denied();
  at=now();if(at<authTime*1000||at-authTime*1000>AUTH_MAX_MS||exp*1000<=at)throw denied();
  return Object.freeze({uid:who,authTime,expiresAt:exp*1000,googleSubjectSha256:digest(google[0])});
 }
 async function current(bearer,a){const p=await actor(bearer);if(!same(p,a))throw denied();return p;}
 async function begin(bearer){
  const first=await actor(bearer),prior=checkedPin(await ports.readPin());
  if(prior){if(!pinMatches(prior,first))throw denied();await current(bearer,first);return {status:'already-enrolled'};}
  const a=await current(bearer,first),issuedAt=now(),raw=randomBytes(32).toString('hex');
  const c=Object.freeze({v:1,ownerUid:a.uid,googleSubjectSha256:a.googleSubjectSha256,authTime:a.authTime,nonceHash:digest(raw),issuedAt,expiresAt:Math.min(issuedAt+CHALLENGE_MS,a.authTime*1000+AUTH_MAX_MS,a.expiresAt)});
  checkedChallenge(c);
  const receipt=await ports.issueChallenge(c);
  if(!exact(receipt,['issued','challenge'])||receipt.issued!==true||!sameFields(checkedChallenge(receipt.challenge),c))throw denied();
  await current(bearer,a);if(now()>=c.expiresAt)throw denied();
  return {status:'confirm-required',challenge:raw,expiresAt:c.expiresAt};
 }
 async function confirm(bearer,raw){
  if(!nonce(raw))throw denied();
  const first=await actor(bearer),prior=checkedPin(await ports.readPin());
  // Once created, a repeat confirmation never creates, replaces or discloses pin.
  if(prior)throw denied();
  const a=await current(bearer,first),createdAt=now();
  const pin=Object.freeze({v:1,ownerUid:a.uid,googleSubjectSha256:a.googleSubjectSha256,createdAt});
  // Port MUST atomically consume exactly the server challenge and create-if-
  // absent pin in one Firestore transaction, check Firestore deletion marker
  // inside it. Auth and RTDB cannot be in that transaction: check both again
  // after commit. Never claim atomic cross-store revocation or rollback a pin.
  const receipt=await ports.consumeAndCreatePin({pin,authTime:a.authTime,nonceHash:digest(raw),now:createdAt});
  if(!exact(receipt,['created','pin'])||receipt.created!==true||!sameFields(checkedPin(receipt.pin),pin))throw denied();
  await current(bearer,a);
  if(!pinMatches(checkedPin(await ports.readPin()),a))throw denied();
  return {status:'enrolled'}; // no permanent UID or provider subject returned
 }
 return Object.freeze({
  async call(bearer,data){try{
    if(exact(data,['action'])&&data.action==='begin')return await begin(bearer);
    if(exact(data,['action','challenge'])&&data.action==='confirm-owner-enrollment')return await confirm(bearer,data.challenge);
    throw denied();
  }catch{throw denied();}},
  // Downstream service-only check, not an endpoint or renderer claim. Every
  // privileged action MUST independently check its own scope/consent/epoch.
  async verifyPinnedActor(bearer){try{
    const a=await actor(bearer),pin=checkedPin(await ports.readPin());
    if(!pinMatches(pin,a))throw denied();await current(bearer,a);
    return Object.freeze({uid:a.uid,authTime:a.authTime});
  }catch{throw denied();}}
 });
}
function makeOwnerEnrollmentFixture({ownerEmail,ports,clock=()=>Date.now()}){
 if(typeof ownerEmail!=='string'||!/^[a-z0-9-]+@example\.invalid$/.test(ownerEmail))throw denied();
 return makeBoundary({ownerEmail,ports,clock});
}
function createProductionOwnerEnrollment({ports,clock=()=>Date.now()}={}){if(!OWNER_ENROLLMENT_READY)throw denied();return makeBoundary({ownerEmail:OWNER_EMAIL,ports,clock});}
module.exports={OWNER_ENROLLMENT_READY,OWNER_EMAIL,makeOwnerEnrollmentFixture,createProductionOwnerEnrollment};
