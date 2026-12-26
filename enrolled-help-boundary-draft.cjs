'use strict';
/** DORMANT composition candidate. No callable/HTTP registration, no SDK init,
 * no live owner UID or client-provided pin. This fixture uses the exact broker
 * and a server-only immutable pin read port; separate production IAM, exact
 * store adapter, emulator and real device proof required. */
const {createHash,timingSafeEqual}=require('node:crypto');
const {createHelpBroker}=require('./help-broker.cjs');
const ENROLLED_HELP_BOUNDARY_READY=false;
const fail=()=>Error('Help authority unavailable');
const uidOk=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(v)&&v!=='timor-worker-v1'&&!/^__.*__$/.test(v);
const emailOk=v=>typeof v==='string'&&v.length>2&&v.length<=254&&v===v.toLowerCase()&&/^[^\s@]+@[^\s@]+$/.test(v);
const hex=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const sha=v=>createHash('sha256').update(v,'utf8').digest('hex');
const eq=(a,b)=>hex(a)&&hex(b)&&timingSafeEqual(Buffer.from(a,'hex'),Buffer.from(b,'hex'));
const own=(v,k)=>{if(!v||typeof v!=='object')return undefined;const d=Object.getOwnPropertyDescriptor(v,k);return d&&Object.hasOwn(d,'value')?d.value:undefined;};
const exact=(v,ks)=>!!v&&typeof v==='object'&&!Array.isArray(v)&&[Object.prototype,null].includes(Object.getPrototypeOf(v))&&Reflect.ownKeys(v).length===ks.length&&ks.every(k=>Object.hasOwn(v,k)&&Object.getOwnPropertyDescriptor(v,k).enumerable&&Object.hasOwn(Object.getOwnPropertyDescriptor(v,k),'value'));
const authTimeValid=(authTime,now)=>Number.isSafeInteger(authTime)&&authTime>0&&authTime<=Math.floor(Number.MAX_SAFE_INTEGER/1000)&&authTime*1000<=now&&now-authTime*1000<=15*60*1000;
const subjectOk=s=>typeof s==='string'&&s.length>0&&s.length<=512&&!/[\x00-\x1f\x7f]/.test(s);
const validPin=p=>exact(p,['v','ownerUid','googleSubjectSha256','createdAt'])&&p.v===1&&uidOk(p.ownerUid)&&hex(p.googleSubjectSha256)&&Number.isSafeInteger(p.createdAt)&&p.createdAt>0;
const samePin=(a,b)=>validPin(a)&&validPin(b)&&a.ownerUid===b.ownerUid&&eq(a.googleSubjectSha256,b.googleSubjectSha256)&&a.createdAt===b.createdAt;
function makeBoundary({auth,firestore,serverTimestamp,readPin,deletedStatus,ownerEmail,clock=()=>Date.now()}){
 if(!emailOk(ownerEmail)||!auth||typeof auth.verifyIdToken!=='function'||typeof auth.getUser!=='function'||!firestore||typeof serverTimestamp!=='function'||typeof readPin!=='function'||typeof deletedStatus!=='function')throw fail();
 const now=()=>{const v=clock();if(!Number.isSafeInteger(v)||v<=0)throw fail();return v;};
 async function getPin(){const p=await readPin();if(!validPin(p))throw fail();return Object.freeze({...p});}
 async function pinStill(p){return samePin(p,await getPin());}
 async function currentAccount(p,uid,authTime,claimedEmail=null){
  if(!uidOk(uid)||!authTimeValid(authTime,now()))return false;
  try{
   if(!await pinStill(p))return false;
   const u=await auth.getUser(uid),validAfter=Date.parse(own(u,'tokensValidAfterTime')??''),pd=own(u,'providerData'),claims=own(u,'customClaims');
   const providers=Array.isArray(pd)?pd.map(x=>own(x,'providerId')):[];
   if(own(u,'uid')!==uid||own(u,'disabled')!==false||own(u,'emailVerified')!==true||!emailOk(own(u,'email'))||claimedEmail!==null&&own(u,'email')!==claimedEmail||own(claims,'timorWorker')===true||!Number.isFinite(validAfter)||authTime*1000<validAfter||!providers.length)return false;
   if(uid===p.ownerUid){
    const google=pd.filter(x=>own(x,'providerId')==='google.com');
    if(own(u,'email')!==ownerEmail||google.length!==1||!subjectOk(own(google[0],'uid'))||!eq(sha(own(google[0],'uid')),p.googleSubjectSha256))return false;
   }else if(own(u,'email')===ownerEmail||!providers.some(v=>v==='google.com'||v==='password'))return false;
   const d=await deletedStatus(uid);
   return exact(d,['firestore','rtdb'])&&d.firestore===false&&d.rtdb===false&&authTimeValid(authTime,now())&&await pinStill(p);
  }catch{return false;}
 }
 async function proveToken(token,p){
  if(typeof token!=='string'||token.length<10||token.length>8192||!/^[A-Za-z0-9._-]+$/.test(token))throw fail();
  const c=await auth.verifyIdToken(token,true),at=now(),id=own(c,'uid'),email=own(c,'email'),authTime=own(c,'auth_time'),iat=own(c,'iat'),exp=own(c,'exp'),fb=own(c,'firebase'),provider=own(fb,'sign_in_provider');
  if(!uidOk(id)||own(c,'sub')!==id||!emailOk(email)||own(c,'email_verified')!==true||own(c,'timorWorker')===true||!authTimeValid(authTime,at)||!Number.isSafeInteger(iat)||iat<authTime||iat*1000>at||!Number.isSafeInteger(exp)||exp>Math.floor(Number.MAX_SAFE_INTEGER/1000)||exp<=iat||exp*1000<=at)throw fail();
  if(id===p.ownerUid){
   const google=own(own(fb,'identities'),'google.com');
   if(email!==ownerEmail||provider!=='google.com'||!Array.isArray(google)||google.length!==1||!subjectOk(google[0])||!eq(sha(google[0]),p.googleSubjectSha256))throw fail();
  }else if(email===ownerEmail||!['google.com','password'].includes(provider))throw fail();
  if(!await currentAccount(p,id,authTime,email)||exp*1000<=now())throw fail();
  return Object.freeze({uid:id,authTime,provider});
 }
 return Object.freeze({
  async call(token,input){try{
    if(!exact(input,['data'])||!input.data||typeof input.data!=='object'||Array.isArray(input.data)||Buffer.byteLength(JSON.stringify(input))>4096)throw fail();
    // Never use a request UID or an arbitrary server env string as the pin.
    // Read exact server-owned singleton record. No enrollment means unavailable.
    const pin=await getPin(),before=await proveToken(token,pin);
    const broker=createHelpBroker({auth,firestore,serverTimestamp,pinnedOwnerUid:pin.ownerUid,enabled:true,clock,requireTrustedPeer:true,peerGuard:({uid,authTime})=>currentAccount(pin,uid,authTime)});
    const result=await broker({auth:{uid:before.uid},rawRequest:{headers:{authorization:'Bearer '+token}},data:input.data});
    // Auth/RTDB/Firestore cannot be atomically current. Recheck both exact
    // pin and actor before releasing any response; local terminal lease still
    // required. A committed request is not retried on lost/stale receipt.
    if(!await pinStill(pin))throw fail();
    const after=await proveToken(token,pin);if(after.uid!==before.uid||after.authTime!==before.authTime||after.provider!==before.provider)throw fail();
    return {result};
  }catch{throw fail();}}
 });
}
function makeEnrolledHelpBoundaryFixture(config){if(typeof config?.ownerEmail!=='string'||!/^[a-z0-9-]+@example\.invalid$/.test(config.ownerEmail))throw fail();return makeBoundary(config);}
function createProductionEnrolledHelpBoundary(config={}){if(!ENROLLED_HELP_BOUNDARY_READY)throw fail();return makeBoundary({...config,ownerEmail:'boxtimur003@gmail.com'});}
module.exports={ENROLLED_HELP_BOUNDARY_READY,makeEnrolledHelpBoundaryFixture,createProductionEnrolledHelpBoundary};
