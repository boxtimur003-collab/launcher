'use strict';
// Dormant credential-free Firebase self-proof candidate. No route, SDK init,
// live token, account list, or arbitrary endpoint. Test transport is mandatory.
const {X509Certificate,verify:verifySignature,constants,createHash}=require('node:crypto');
const FIREBASE_PUBLIC_SELF_READY=false;
const PROJECT='launcher-timor';
const DEMO_PROJECT='demo-own-guidance-dual-self';
const CERT_URL='https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';
const LOOKUP_URL='https://identitytoolkit.googleapis.com/v1/accounts:lookup';
const deny=()=>Error('Firebase self proof unavailable');
const MAX_TOKEN=8192,MAX_CERT_BODY=65536,MAX_LOOKUP_BODY=32768,MAX_CACHE_MS=3600000,MIN_REFRESH_MS=10000;
const uid=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(v)&&v!=='timor-worker-v1'&&!/^__.*__$/.test(v);
const kid=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(v);
const n=v=>Number.isSafeInteger(v)&&v>0&&v<=Math.floor(Number.MAX_SAFE_INTEGER/1000);
const own=(x,k)=>x&&Object.hasOwn(x,k)?x[k]:undefined;
const exact=(x,k)=>!!x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).sort().join(',')===k.slice().sort().join(',');
const obj=x=>!!x&&typeof x==='object'&&!Array.isArray(x);
// eslint-disable-next-line no-control-regex -- verified provider subject must not contain controls
const subjectOK=v=>typeof v==='string'&&v.length>0&&v.length<=512&&!/[\x00-\x1f\x7f]/.test(v);
const hash=v=>createHash('sha256').update(v,'utf8').digest('hex');
// JSON.parse silently accepts duplicate keys. Reject ambiguous JSON for both
// JWT and authority responses, including duplicate escaped key spellings.
function strictJSON(text){
 if(typeof text!=='string')throw deny();
 let i=0;const ws=()=>{while(/[ \t\r\n]/.test(text[i]??''))i++;};
 // eslint-disable-next-line no-control-regex -- JSON strings cannot contain unescaped control characters
 const string=()=>{const m=/"(?:[^"\\\u0000-\u001f]|\\(?:["\\/bfnrt]|u[0-9a-fA-F]{4}))*"/y;m.lastIndex=i;const r=m.exec(text);if(!r)throw deny();i=m.lastIndex;return JSON.parse(r[0]);};
 function val(depth){
  if(depth>24)throw deny();ws();const c=text[i];
  if(c==='"')return string();
  if(c==='{'){i++;const o=Object.create(null);ws();if(text[i]==='}'){i++;return o;}for(;;){ws();const k=string();if(Object.hasOwn(o,k))throw deny();ws();if(text[i++]!==':')throw deny();o[k]=val(depth+1);ws();const end=text[i++];if(end==='}')return o;if(end!==',')throw deny();}}
  if(c==='['){i++;const a=[];ws();if(text[i]===']'){i++;return a;}for(;;){a.push(val(depth+1));ws();const end=text[i++];if(end===']')return a;if(end!==',')throw deny();}}
  const m=/(?:true|false|null|-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?(?:[eE][+-]?[0-9]+)?)/y;m.lastIndex=i;const r=m.exec(text);if(!r)throw deny();i=m.lastIndex;const v=JSON.parse(r[0]);if(typeof v==='number'&&!Number.isFinite(v))throw deny();return v;
 }
 const result=val(0);ws();if(i!==text.length)throw deny();return result;
}
const utf8=b=>new TextDecoder('utf-8',{fatal:true}).decode(b);
function base64url(s){if(typeof s!=='string'||!s.length||!/^[A-Za-z0-9_-]+$/.test(s))throw deny();const b=Buffer.from(s,'base64url');if(b.toString('base64url')!==s)throw deny();return b;}
function abortable(p,signal){
 if(signal.aborted)return Promise.reject(deny());return new Promise((resolve,reject)=>{const abort=()=>reject(deny());signal.addEventListener('abort',abort,{once:true});Promise.resolve(p).then(resolve,reject).finally(()=>signal.removeEventListener('abort',abort));});
}
async function responseJSON(response,url,limit,signal){
 if(!response||response.status!==200||response.redirected||response.url!==url||!/^application\/json(?:;|$)/i.test(response.headers.get('content-type')??''))throw deny();
 const length=response.headers.get('content-length');if(length!==null&&(!/^\d+$/.test(length)||Number(length)>limit))throw deny();
 const reader=response.body?.getReader();if(!reader)throw deny();let count=0;const chunks=[];
 try{for(;;){const {done,value}=await abortable(reader.read(),signal);if(done)break;count+=value.length;if(count>limit)throw deny();chunks.push(value);}}
 finally{void reader.cancel().catch(()=>{});try{reader.releaseLock();}catch{/* no body retained */}}
 return strictJSON(utf8(Buffer.concat(chunks)));
}
function expiry(headers,now){
 const header=headers.get('cache-control')??'',parts=header.split(',').map(x=>x.trim().toLowerCase()),ages=parts.filter(x=>x.startsWith('max-age='));
 if(ages.length!==1||!/^max-age=\d{1,9}$/.test(ages[0])||parts.includes('no-store')||parts.includes('no-cache'))throw deny();
 const age=headers.get('age')??'0';if(!/^\d{1,9}$/.test(age))throw deny();
 const remain=Number(ages[0].slice(8))-Number(age);if(remain<=0)throw deny();
 return now+Math.min(remain*1000,MAX_CACHE_MS);
}
function certificate(pem,now){
 if(typeof pem!=='string'||pem.length>8192||!/^-----BEGIN CERTIFICATE-----\r?\n[A-Za-z0-9+/=\r\n]+-----END CERTIFICATE-----\r?\n?$/.test(pem))throw deny();
 const c=new X509Certificate(pem),from=Date.parse(c.validFrom),to=Date.parse(c.validTo),key=c.publicKey,bits=key.asymmetricKeyDetails?.modulusLength;
 if(!Number.isFinite(from)||!Number.isFinite(to)||from>now||to<=now||key.asymmetricKeyType!=='rsa'||!Number.isSafeInteger(bits)||bits<2048||bits>4096)throw deny();
 return {key,from,to,bits};
}
function createCore({project,fetchImpl,apiKey,clock,readSelfMarkers,readSelfFriendship,ownerPin}){
 if(![PROJECT,DEMO_PROJECT].includes(project)||typeof fetchImpl!=='function'||typeof clock!=='function'||typeof readSelfMarkers!=='function'||typeof readSelfFriendship!=='function'||!uid(ownerPin?.uid)||typeof ownerPin.googleSubjectSha256!=='string'||!/^[a-f0-9]{64}$/.test(ownerPin.googleSubjectSha256)||typeof apiKey!=='string'||!/^[A-Za-z0-9_-]{1,128}$/.test(apiKey))throw deny();
 const pinned=Object.freeze({...ownerPin}),lookup=LOOKUP_URL+'?key='+encodeURIComponent(apiKey);
 let cache=null,inflight=null,lastAttempt=-Infinity,highWater=0;
 function now(){const t=clock();if(!n(t)||t<highWater)throw deny();highWater=t;return t;}
 // Only public cert material may be cached; never cache caller identity or
 // lookup responses. Single-flight and bounded refresh prevent kid spray.
 async function refresh(){
  if(inflight)return inflight;
  const started=now();if(started-lastAttempt<MIN_REFRESH_MS)throw deny();
  lastAttempt=started;
  const job=(async()=>{
   try{
    const signal=AbortSignal.timeout(3000),response=await abortable(fetchImpl(CERT_URL,{method:'GET',redirect:'error',credentials:'omit',cache:'no-store',headers:{Accept:'application/json'},signal}),signal);
    const body=await responseJSON(response,CERT_URL,MAX_CERT_BODY,signal),at=now(),until=expiry(response.headers,started);
    if(!obj(body)||!Object.keys(body).length||Object.keys(body).length>16||until<=at)throw deny();
    const keys=new Map();for(const [id,pem] of Object.entries(body)){if(!kid(id))throw deny();keys.set(id,certificate(pem,at));}
    cache={until,keys};return cache;
   }catch{cache=null;throw deny();}
  })();
  inflight=job;try{return await job;}finally{if(inflight===job)inflight=null;}
 }
 async function keyFor(id,signal){
  let at=now(),c=cache;
  if(inflight)c=await abortable(inflight,signal);
  else if(!c||c.until<=at||!c.keys.has(id))c=await abortable(refresh(),signal);
  at=now();const k=c?.keys.get(id);
  if(!k||c.until<=at||k.from>at||k.to<=at)throw deny();return k;
 }
 function claimShape(t,at){
  const sub=own(t,'sub'),auth=own(t,'auth_time'),iat=own(t,'iat'),exp=own(t,'exp'),fb=own(t,'firebase'),provider=own(fb,'sign_in_provider');
  const email=own(t,'email');if(!obj(t)||!uid(sub)||own(t,'aud')!==project||own(t,'iss')!=='https://securetoken.google.com/'+project||own(t,'uid')!==undefined&&t.uid!==sub||own(t,'user_id')!==undefined&&t.user_id!==sub||own(t,'email_verified')!==true||typeof email!=='string'||email.length>254||!/^[^\s@]+@[^\s@]+$/.test(email)||own(t,'timorWorker')!==undefined&&t.timorWorker!==false||!obj(fb)||own(fb,'tenant')!==undefined||!['google.com','password'].includes(provider)||!n(auth)||!n(iat)||!n(exp)||own(t,'nbf')!==undefined&&(!n(t.nbf)||t.nbf*1000>at)||auth>iat||iat*1000>at||at-auth*1000>=900000||exp<=iat||exp-iat>3600||exp*1000<=at)throw deny();
  const google=own(own(fb,'identities'),'google.com');
  if(provider==='google.com'&&(!Array.isArray(google)||google.length!==1||!subjectOK(google[0])))throw deny();
  return {uid:sub,email,authTime:auth,iat,exp,provider,google:provider==='google.com'?google[0]:null};
 }
 async function signed(token,signal){
  if(typeof token!=='string'||token.length>MAX_TOKEN||signal.aborted)throw deny();const parts=token.split('.');if(parts.length!==3)throw deny();
  const h=strictJSON(utf8(base64url(parts[0]))),t=strictJSON(utf8(base64url(parts[1]))),signature=base64url(parts[2]);
  if(!(exact(h,['alg','kid'])||exact(h,['alg','kid','typ'])&&h.typ==='JWT')||h.alg!=='RS256'||!kid(h.kid))throw deny();
  // Reject malformed claims before public-key refresh; never trust them until signature is checked.
  claimShape(t,now());const k=await keyFor(h.kid,signal);
  if(signature.length!==k.bits/8||!verifySignature('RSA-SHA256',Buffer.from(parts[0]+'.'+parts[1]),{key:k.key,padding:constants.RSA_PKCS1_PADDING},signature)||signal.aborted)throw deny();
  return claimShape(t,now());
 }
 return async function verifySelf(token,scope,externalSignal){
  try{
   if(!exact(scope,['request','generation','hostUid','hostDevice','helperUid','helperDevice','target'])||!['request','generation','hostUid','hostDevice','helperUid','helperDevice'].every(k=>uid(scope[k]))||scope.target!=='launcher-window'||scope.hostUid===scope.helperUid||scope.helperUid!==pinned.uid)throw deny();
   const signal=AbortSignal.any([externalSignal??new AbortController().signal,AbortSignal.timeout(3000)]),t=await signed(token,signal);
   if(![scope.hostUid,scope.helperUid].includes(t.uid))throw deny();
   const role=t.uid===pinned.uid?'helper':'host';if(role==='helper'&&(t.provider!=='google.com'||hash(t.google)!==pinned.googleSubjectSha256))throw deny();
   // Only the active caller's own ID token, never localId/email/peer selector.
   const response=await abortable(fetchImpl(lookup,{method:'POST',redirect:'error',credentials:'omit',cache:'no-store',headers:{'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify({idToken:token}),signal}),signal);
   const body=await responseJSON(response,lookup,MAX_LOOKUP_BODY,signal),u=Array.isArray(body?.users)&&body.users.length===1?body.users[0]:null;
   // Conservative explicit fields. Omitted current worker/revocation metadata
   // remains unavailable until production semantics independently confirmed.
   if(!obj(u)||u.localId!==t.uid||u.email!==t.email||u.emailVerified!==true||u.disabled!==false||typeof u.validSince!=='string'||!/^\d{1,13}$/.test(u.validSince)||!n(Number(u.validSince))||t.authTime<Number(u.validSince)||!Array.isArray(u.providerUserInfo)||typeof u.customAttributes!=='string'||u.customAttributes.length>2048)throw deny();
   const claims=strictJSON(u.customAttributes);if(!obj(claims)||own(claims,'timorWorker')!==undefined&&claims.timorWorker!==false)throw deny();
   const providers=u.providerUserInfo.filter(x=>obj(x)&&x.providerId===t.provider);
   if(providers.length!==1||t.provider==='google.com'&&providers[0].rawId!==t.google)throw deny();
   const markers=await abortable(readSelfMarkers({uid:t.uid,token,signal}),signal);
   if(!exact(markers,['firestore','rtdb'])||markers.firestore!==false||markers.rtdb!==false)throw deny();
   const friendship=await abortable(readSelfFriendship({uid:t.uid,scope,token,signal}),signal);
   if(!exact(friendship,['accepted','gateOpen'])||friendship.accepted!==true||friendship.gateOpen!==true||signal.aborted||t.exp*1000<=now()||now()-t.authTime*1000>=900000)throw deny();
   return Object.freeze({uid:t.uid,role,authTime:t.authTime,exp:t.exp,verified:true});
  }catch{throw deny();}
 };
}
function createFixtureFirebasePublicSelf({project,fetchImpl,clock=()=>Date.now(),readSelfMarkers,readSelfFriendship,ownerPin}){
 // Only explicit synthetic injected transport, no native/global fetch fallback.
 if(![DEMO_PROJECT,PROJECT].includes(project)||typeof fetchImpl!=='function'||fetchImpl===globalThis.fetch)throw deny();
 return createCore({project,fetchImpl,clock,readSelfMarkers,readSelfFriendship,ownerPin,apiKey:'fixture-public-api-key'});
}
function createProductionFirebasePublicSelf(){throw deny();}
module.exports={FIREBASE_PUBLIC_SELF_READY,PROJECT,CERT_URL,LOOKUP_URL,createFixtureFirebasePublicSelf,createProductionFirebasePublicSelf};
