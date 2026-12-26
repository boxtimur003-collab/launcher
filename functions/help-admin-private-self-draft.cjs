'use strict';
// Alternative private self-proof candidate using a trusted injected Admin
// Auth instance. Demo Auth emulator only; no SDK initialization, credentials,
// user listing/peer lookup, live route, or enabling the public-self verifier.
const {createHash,timingSafeEqual}=require('node:crypto');
const ADMIN_PRIVATE_SELF_READY=false;
const PROJECT='demo-own-guidance-dual-self',HOST='127.0.0.1:9199';
const deny=()=>Error('Admin private self proof unavailable');
const uid=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(x)&&x!=='timor-worker-v1'&&!/^__.*__$/.test(x);
const hex=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const n=x=>Number.isSafeInteger(x)&&x>0&&x<=Math.floor(Number.MAX_SAFE_INTEGER/1000);
const own=(x,k)=>{if(!x||typeof x!=='object')return undefined;const d=Object.getOwnPropertyDescriptor(x,k);return d&&Object.hasOwn(d,'value')?d.value:undefined;};
const exact=(x,k)=>!!x&&typeof x==='object'&&!Array.isArray(x)&&[Object.prototype,null].includes(Object.getPrototypeOf(x))&&Reflect.ownKeys(x).length===k.length&&k.every(v=>{const d=Object.getOwnPropertyDescriptor(x,v);return !!d&&d.enumerable&&Object.hasOwn(d,'value');});
const hash=x=>createHash('sha256').update(x,'utf8').digest('hex');
const eq=(a,b)=>hex(a)&&hex(b)&&timingSafeEqual(Buffer.from(a,'hex'),Buffer.from(b,'hex'));
// eslint-disable-next-line no-control-regex -- reject control characters in provider subject
const subjectOK=x=>typeof x==='string'&&x.length>0&&x.length<=512&&!/[\x00-\x1f\x7f]/.test(x);
const pinOK=p=>exact(p,['v','ownerUid','googleSubjectSha256','createdAt'])&&p.v===1&&uid(p.ownerUid)&&hex(p.googleSubjectSha256)&&n(p.createdAt);
const samePin=(a,b)=>pinOK(a)&&pinOK(b)&&a.ownerUid===b.ownerUid&&eq(a.googleSubjectSha256,b.googleSubjectSha256)&&a.createdAt===b.createdAt;
const scopeOK=s=>exact(s,['request','generation','hostUid','hostDevice','helperUid','helperDevice','target'])&&['request','generation','hostUid','hostDevice','helperUid','helperDevice'].every(k=>uid(s[k]))&&s.target==='launcher-window'&&s.hostUid!==s.helperUid;
function abortable(p,signal){
 if(signal.aborted)return Promise.reject(deny());return new Promise((resolve,reject)=>{const abort=()=>reject(deny());signal.addEventListener('abort',abort,{once:true});Promise.resolve(p).then(resolve,reject).finally(()=>signal.removeEventListener('abort',abort));});
}
function createDemoAdminPrivateSelf({project,auth,readPin,readSelfMarkers,readSelfFriendship,clock=()=>Date.now()}){
 if(project!==PROJECT||process.env.FIREBASE_AUTH_EMULATOR_HOST!==HOST||auth?.app?.options?.projectId!==PROJECT||typeof auth.verifyIdToken!=='function'||typeof auth.getUser!=='function'||[readPin,readSelfMarkers,readSelfFriendship,clock].some(f=>typeof f!=='function'))throw deny();
 let highWater=0;
 const now=()=>{const t=clock();if(!n(t)||t<highWater)throw deny();highWater=t;return t;};
 async function pin(signal){const p=await abortable(readPin(),signal);if(!pinOK(p)||p.createdAt>now())throw deny();return Object.freeze({...p});}
 return async function verifySelf(token,scope,externalSignal){
  try{
   if(typeof token!=='string'||token.length>8192||!/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]*$/.test(token)||!scopeOK(scope))throw deny();
   const signal=AbortSignal.any([externalSignal??new AbortController().signal,AbortSignal.timeout(3000)]);if(signal.aborted)throw deny();
   const p=await pin(signal);if(scope.helperUid!==p.ownerUid)throw deny();
   // SDK checks signature and revocation in real mode; the emulator accepts
   // synthetic unsigned tokens, hence this factory can NEVER be production.
   const t=await abortable(auth.verifyIdToken(token,true),signal),at=now(),id=own(t,'uid'),sub=own(t,'sub'),authTime=own(t,'auth_time'),iat=own(t,'iat'),exp=own(t,'exp'),email=own(t,'email'),fb=own(t,'firebase'),provider=own(fb,'sign_in_provider');
   if(!uid(id)||sub!==id||own(t,'aud')!==PROJECT||own(t,'iss')!=='https://securetoken.google.com/'+PROJECT||own(t,'email_verified')!==true||typeof email!=='string'||email.length>254||!/^[^\s@]+@[^\s@]+$/.test(email)||own(t,'timorWorker')!==false||own(fb,'tenant')!==undefined||!n(authTime)||!n(iat)||!n(exp)||authTime>iat||iat*1000>at||at-authTime*1000>=900000||exp<=iat||exp-iat>3600||exp*1000<=at||!['google.com','password'].includes(provider)||![scope.hostUid,scope.helperUid].includes(id)||signal.aborted)throw deny();
   const role=id===p.ownerUid?'helper':'host',google=own(own(fb,'identities'),'google.com');
   if(provider==='google.com'&&(!Array.isArray(google)||google.length!==1||!subjectOK(google[0])))throw deny();
   if(role==='helper'&&(provider!=='google.com'||!eq(hash(google[0]),p.googleSubjectSha256))||role==='host'&&provider==='google.com'&&eq(hash(google[0]),p.googleSubjectSha256))throw deny();
   // Only the exact verified self UID. No peer target, email query, list,
   // getUsers, token cache or arbitrary uid from caller.
   const u=await abortable(auth.getUser(id),signal),claims=own(u,'customClaims'),pd=own(u,'providerData'),tenant=own(u,'tenantId'),validAfter=Date.parse(own(u,'tokensValidAfterTime')??'');
   // SDK normalizes disabled; current UserRecord contract is trusted only
   // within this demo. Missing claims/cutoff and unknown worker status deny.
   if(own(u,'uid')!==id||own(u,'disabled')!==false||own(u,'emailVerified')!==true||own(u,'email')!==email||tenant!==undefined&&tenant!==null||!claims||typeof claims!=='object'||Array.isArray(claims)||own(claims,'timorWorker')!==false||!Number.isFinite(validAfter)||validAfter<=0||authTime*1000<validAfter||!Array.isArray(pd)||signal.aborted)throw deny();
   const providers=pd.filter(x=>own(x,'providerId')===provider);
   if(providers.length!==1||provider==='google.com'&&own(providers[0],'uid')!==google[0])throw deny();
   const markers=await abortable(readSelfMarkers({uid:id,token,signal}),signal);
   if(!exact(markers,['firestore','rtdb'])||markers.firestore!==false||markers.rtdb!==false||signal.aborted)throw deny();
   const friendship=await abortable(readSelfFriendship({uid:id,scope,token,signal}),signal);
   if(!exact(friendship,['accepted','gateOpen'])||friendship.accepted!==true||friendship.gateOpen!==true||!samePin(p,await pin(signal))||signal.aborted||exp*1000<=now()||now()-authTime*1000>=900000)throw deny();
   return Object.freeze({uid:id,role,authTime,exp,verified:true});
  }catch{throw deny();}
 };
}
function createProductionAdminPrivateSelf(){throw deny();}
module.exports={ADMIN_PRIVATE_SELF_READY,createDemoAdminPrivateSelf,createProductionAdminPrivateSelf};
