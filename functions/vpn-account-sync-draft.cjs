'use strict';
// DORMANT: not imported by index.cjs, no SDK initialization/exported endpoint, production flag false.
const {createHash,createPublicKey,verify}=require('node:crypto');
const {CONTROL,paths,acceptedVpnAuthority}=require('./vpn-account-authority-draft.cjs');
const VPN_ACCOUNT_SYNC_SERVER_ENABLED=false;
const AT='timor/vpn/account-attestation/v1', CMD='timor/vpn/account-command/v1', TTL=30_000, MAX_RECORDS=128, MAX_ACTIVE=12;
const exact=(x,k)=>!!x&&typeof x==='object'&&!Array.isArray(x)&&[Object.prototype,null].includes(Object.getPrototypeOf(x))&&Reflect.ownKeys(x).length===k.length&&k.every(n=>{const d=Object.getOwnPropertyDescriptor(x,n);return !!d&&d.enumerable&&Object.hasOwn(d,'value');});
// Only JSON-shaped own data. Reject accessors, symbols, unexpected prototypes,
// arrays, excess depth/fields/bytes before any async adapter receives the request.
function freezeData(x,depth=0,budget={left:70000}){
 if(depth>4)fail('invalid-argument');
 if(typeof x==='string'){if(x.length>44000)fail('invalid-argument');budget.left-=Buffer.byteLength(x,'utf8');if(budget.left<0)fail('invalid-argument');return x;}
 if(x===null||typeof x==='boolean'||Number.isSafeInteger(x))return x;
 if(!x||typeof x!=='object'||Array.isArray(x)||![Object.prototype,null].includes(Object.getPrototypeOf(x)))fail('invalid-argument');
 const names=Reflect.ownKeys(x);if(names.length>16||names.some(n=>typeof n!=='string'||n.length>64||n==='__proto__'))fail('invalid-argument');
 const out=Object.create(null);for(const n of names){const d=Object.getOwnPropertyDescriptor(x,n);if(!d||!d.enumerable||!Object.hasOwn(d,'value'))fail('invalid-argument');budget.left-=n.length;if(budget.left<0)fail('invalid-argument');out[n]=freezeData(d.value,depth+1,budget);}return Object.freeze(out);
}
function own(x,k){const d=x&&Object.getOwnPropertyDescriptor(x,k);if(!d||!Object.hasOwn(d,'value'))fail('invalid-argument');return d.value;}
function snapshotRequest(req){const x=freezeData(own(req,'data'));const w=parseCommand(x);if(w===null)fail('invalid-argument');const bearer=own(own(own(req,'rawRequest'),'headers'),'authorization'),authUid=own(own(req,'auth'),'uid');if(typeof bearer!=='string'||bearer.length>8192||!uid(authUid))fail('unauthenticated');return Object.freeze({x,w:Object.freeze(w),bearer,authUid});}

const uid=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(x)&&!/^__.*__$/.test(x);
const id=x=>typeof x==='string'&&/^[a-f0-9]{32}$/.test(x);
const hash=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const seq=x=>Number.isSafeInteger(x)&&x>0;
const b64=(x,min,max)=>typeof x==='string'&&x.length<=Math.ceil(max*4/3)&&/^[A-Za-z0-9_-]+$/.test(x)&&Buffer.from(x,'base64url').length>=min&&Buffer.from(x,'base64url').length<=max&&Buffer.from(x,'base64url').toString('base64url')===x;
const envelope=x=>exact(x,['v','nonce','tag','body'])&&x.v===1&&b64(x.nonce,12,12)&&b64(x.tag,16,16)&&b64(x.body,1,32768);
const recovery=x=>exact(x,['v','nonce','tag','body','salt','kdf'])&&x.v===1&&x.kdf==='scrypt-v1'&&b64(x.salt,16,16)&&b64(x.nonce,12,12)&&b64(x.tag,16,16)&&b64(x.body,32,32);
const operations=new Set(['attest','read','list','put','delete','recovery-read','close']);
const fail=(code='permission-denied')=>{const e=Error('VPN sync unavailable');e.code=code;throw e;};
function key(x){if(!exact(x,['kty','crv','x','y'])||x.kty!=='EC'||x.crv!=='P-256'||!b64(x.x,32,32)||!b64(x.y,32,32))return null;try{return createPublicKey({key:x,format:'jwk'});}catch{return null;}}
const deviceId=k=>createHash('sha256').update(k.export({type:'spki',format:'der'})).digest('hex');
const wireEnvelope=x=>[x.v,x.nonce,x.tag,x.body];
const cleanEnvelope=x=>Object.freeze({v:x.v,nonce:x.nonce,tag:x.tag,body:x.body});
function payload(x,op){if(['attest','list','recovery-read','close'].includes(op))return exact(x,[])?[]:null;if(op==='read')return exact(x,['profileId'])&&id(x.profileId)?[x.profileId]:null;if(op==='delete')return exact(x,['profileId','revision','keyId'])&&id(x.profileId)&&id(x.keyId)&&seq(x.revision)?[x.profileId,x.revision,x.keyId]:null;return exact(x,['profileId','revision','keyId','ciphertext'])&&id(x.profileId)&&id(x.keyId)&&seq(x.revision)&&envelope(x.ciphertext)?[x.profileId,x.revision,x.keyId,...wireEnvelope(x.ciphertext)]:null;}
function commandBytes(p,x,w){return Buffer.from(JSON.stringify([CMD,p.uid,p.authTime,x.session,x.nonce,x.deviceKeyId,x.generation,x.sequence,x.at,x.op,w]),'utf8');}
function attestationBytes(b){return Buffer.from(JSON.stringify([AT,b.v,b.aud,b.uid,b.session,b.nonce,b.deviceKeyId,b.generation,b.issuedAt,b.expiresAt,b.authTime,b.gateOpen,b.vpnAllowed]),'utf8');}
function parseCommand(x){return exact(x,['session','nonce','deviceKeyId','generation','sequence','at','op','payload','signature'])&&id(x.session)&&id(x.nonce)&&hash(x.deviceKeyId)&&id(x.generation)&&seq(x.sequence)&&seq(x.at)&&operations.has(x.op)&&b64(x.signature,64,64)?payload(x.payload,x.op):null;}
async function principal(auth,req,now){const bearer=req.bearer;if(typeof bearer!=='string'||bearer.length>8192||!/^Bearer [A-Za-z0-9_.-]+$/.test(bearer))fail('unauthenticated');let t;try{t=await auth.verifyIdToken(bearer.slice(7),true);}catch{fail('unauthenticated');}const subject=own(t,'uid'),verified=own(t,'email_verified'),authTime=own(t,'auth_time'),exp=own(t,'exp');if(!uid(subject)||req.authUid!==subject||verified!==true||!seq(authTime)||authTime>Math.floor(now/1000)||!seq(exp)||exp*1000<=now)fail('unauthenticated');return Object.freeze({uid:subject,authTime,exp});}
/** Only scoped, exact RTDB reads; no root enumeration; no owner override. Cross-store updates
 * are not atomic. Deployment must add a reviewed single authoritative gate revision/lease. */
async function gateRtdb(rtdb,p){
 const read=async s=>(await rtdb.ref(s).get()).val();const [deleted,on,rawPolicy]=await Promise.all([read('deletedAccounts/'+p.uid),read('gate/on'),read('userCapabilities/'+p.uid)]);
 if(deleted!==null||typeof on!=='boolean')fail();
 // Actual separate dormant user-capability v1 schema. Unlike ordinary feature default,
 // sensitive cloud sync requires explicit affirmative materialization; absence denies sync.
 const c=freezeData(rawPolicy);if(!exact(c,['v','subjectUid','revision','generation','updatedAt','allowed'])||c.v!==1||c.subjectUid!==p.uid||!seq(c.revision)||!id(c.generation)||!seq(c.updatedAt)||!exact(c.allowed,['voice','camera','screen','vpn'])||Object.values(c.allowed).some(v=>typeof v!=='boolean')||c.allowed.vpn!==true)fail();
 const policy={capabilityRevision:c.revision,capabilityGeneration:c.generation,capabilityUpdatedAt:c.updatedAt};
 if(on){const [pin,ok]=await Promise.all([read('gate/pin'),read('gate/ok/'+p.uid)]);if(typeof pin!=='string'||pin.length<6||pin.length>20||ok!==pin)fail();return {on,pin,...policy};}return {on,pin:null,...policy};
}
const samePolicy=(a,b)=>a.on===b.on&&a.pin===b.pin&&a.capabilityRevision===b.capabilityRevision&&a.capabilityGeneration===b.capabilityGeneration&&a.capabilityUpdatedAt===b.capabilityUpdatedAt;
const record=(p,keyId,profileId,d)=>d&&d.uid===p.uid&&d.keyId===keyId&&d.profileId===profileId&&seq(d.revision)&&((d.tombstone===true&&d.ciphertext===null)||(d.tombstone===false&&envelope(d.ciphertext)))?{profileId,revision:d.revision,keyId,tombstone:d.tombstone,ciphertext:d.tombstone?null:cleanEnvelope(d.ciphertext)}:null;
/** Source contract. Adapters only from reviewed composition root; no enable argument. This pure
 * core is exported for isolated tests, NOT Firebase Functions registration. A trusted signer
 * must be nonextractable service key with a pinned public build identity. */
function createVpnSyncDraft({auth,firestore,rtdb,signAttestation,clock=()=>Date.now()}){
 const doc=s=>firestore.doc(s),read=async(tx,d)=>{const s=await tx.get(d);return s.exists?freezeData(s.data()):null;};
 async function handleCore(req){
  const started=clock(),request=snapshotRequest(req),{x,w}=request;if(Math.abs(x.at-started)>5000)fail('invalid-argument');const p=await principal(auth,request,started);
  const gateOn=await gateRtdb(rtdb,p),root='vpnSyncAccounts/'+p.uid,accountRef=doc(root),deviceRef=doc(root+'/devices/'+x.deviceKeyId),authorityPaths=paths(p.uid),authorityRef=doc(authorityPaths.authority),controlRef=doc(CONTROL),policyRef=doc(authorityPaths.policy);
  let committedAccess=null;
  let result=await firestore.runTransaction(async tx=>{
   const now=clock();if(now<started||now-started>5000||p.exp*1000<=now||Math.abs(x.at-now)>5000)fail();
   const [deleted,g,a,d,authority,control,policy]=await Promise.all([read(tx,doc('deletedAccounts/'+p.uid)),read(tx,doc('gate/main')),read(tx,accountRef),read(tx,deviceRef),read(tx,authorityRef),read(tx,controlRef),read(tx,policyRef)]);
   if(deleted||!g||typeof g.on!=='boolean'||g.on!==gateOn.on)fail();
   if(g.on){const ok=await read(tx,doc('gateOk/'+p.uid));if(typeof g.pin!=='string'||g.pin.length<6||g.pin.length>20||g.pin!==gateOn.pin||!ok||ok.pin!==g.pin)fail();}
   if(!a||a.uid!==p.uid||a.enabled!==true||!id(a.keyId)||!id(a.generation)||a.generation!==x.generation||!Number.isSafeInteger(a.profileCount)||a.profileCount<0||a.profileCount>MAX_RECORDS||!Number.isSafeInteger(a.activeProfileCount)||a.activeProfileCount<0||a.activeProfileCount>MAX_ACTIVE||a.activeProfileCount>a.profileCount||!d||d.uid!==p.uid||d.confirmed!==true||d.revoked!==false||d.generation!==a.generation||!Number.isSafeInteger(d.sequence)||d.sequence<0||x.sequence!==d.sequence+1)fail();
   const access=acceptedVpnAuthority({subject:p.uid,account:a,rawControl:control,rawAuthority:authority,rawPolicy:policy,mirror:gateOn});if(!access)fail();committedAccess=access;
   const k=key(d.publicKey);if(!k||deviceId(k)!==x.deviceKeyId||!verify('sha256',commandBytes(p,x,w),{key:k,dsaEncoding:'ieee-p1363'},Buffer.from(x.signature,'base64url')))fail();
   const active=d.authorityRevision===access.revision&&d.authorityGeneration===access.generation&&d.session===x.session&&d.authTime===p.authTime&&seq(d.expiresAt)&&d.expiresAt>now;
   if(x.op!=='attest'&&!active)fail();
   // A live session cannot be silently replaced by another; explicit close or expiry needed.
   if(x.op==='attest'&&!active&&seq(d.expiresAt)&&d.expiresAt>now)fail();
   const patch={sequence:x.sequence};let out;
   if(x.op==='attest'){
    const expiresAt=Math.min(now+TTL,p.exp*1000);patch.session=x.session;patch.authTime=p.authTime;patch.expiresAt=expiresAt;patch.authorityRevision=access.revision;patch.authorityGeneration=access.generation;
    out={attestation:{v:1,aud:'timor-launcher-vpn',uid:p.uid,session:x.session,nonce:x.nonce,deviceKeyId:x.deviceKeyId,generation:x.generation,issuedAt:now,expiresAt,authTime:p.authTime,gateOpen:true,vpnAllowed:true}};
   }else if(x.op==='close'){Object.assign(patch,{session:null,authTime:null,expiresAt:0});out={closed:true};}
   else if(x.op==='recovery-read'){if(!recovery(a.recovery))fail('failed-precondition');out={keyId:a.keyId,ciphertext:{...cleanEnvelope(a.recovery),salt:a.recovery.salt,kdf:a.recovery.kdf}};}
   else if(x.op==='list'){
    const q=await tx.get(firestore.collection(root+'/profiles').limit(MAX_RECORDS+1));if(q.size>MAX_RECORDS||q.size!==a.profileCount)fail();
    const profiles=q.docs.map(s=>record(p,a.keyId,s.id,freezeData(s.data())));if(profiles.some(v=>!v)||profiles.filter(v=>!v.tombstone).length!==a.activeProfileCount)fail();out={keyId:a.keyId,profiles};
   }else{
    const y=x.payload,ref=doc(root+'/profiles/'+y.profileId),old=await read(tx,ref),prior=old?record(p,a.keyId,y.profileId,old):null;
    if(old&&!prior)fail();if(x.op==='read')out={keyId:a.keyId,profile:prior};
    else{if(y.keyId!==a.keyId||prior?.tombstone||y.revision!==(prior?.revision??0)+1||x.op==='delete'&&!prior)fail('aborted');
     if(!prior&&(a.profileCount>=MAX_RECORDS||a.activeProfileCount>=MAX_ACTIVE))fail('resource-exhausted');if(x.op==='delete'&&a.activeProfileCount<1)fail();
     const next={uid:p.uid,keyId:a.keyId,profileId:y.profileId,revision:y.revision,tombstone:x.op==='delete',ciphertext:x.op==='delete'?null:cleanEnvelope(y.ciphertext),updatedAt:now};
     if(prior){tx.set(ref,next);if(next.tombstone)tx.update(accountRef,{activeProfileCount:a.activeProfileCount-1});}else{tx.create(ref,next);tx.update(accountRef,{profileCount:a.profileCount+1,activeProfileCount:a.activeProfileCount+1});}out={keyId:a.keyId,profile:record(p,a.keyId,y.profileId,next)};
    }
   }
   tx.update(deviceRef,patch);return out;
  });
  // Recheck RTDB + fresh revocation on every response incl ciphertext. Single cross-store
  // gate authority remains an activation blocker (an intervening write cannot be undone).
  async function recheck(){
   const now=clock(),fresh=await principal(auth,request,now),rt=await gateRtdb(rtdb,p);
   if(now<started||now-started>5000||fresh.uid!==p.uid||fresh.authTime!==p.authTime||!samePolicy(rt,gateOn))fail();
   await firestore.runTransaction(async tx=>{
    const [deleted,g,a,d,authority,control,policy]=await Promise.all([read(tx,doc('deletedAccounts/'+p.uid)),read(tx,doc('gate/main')),read(tx,accountRef),read(tx,deviceRef),read(tx,authorityRef),read(tx,controlRef),read(tx,policyRef)]);
    if(deleted||!g||g.on!==rt.on||!a||a.uid!==p.uid||a.enabled!==true||a.generation!==x.generation||!d||d.uid!==p.uid||d.confirmed!==true||d.revoked!==false||d.generation!==x.generation||d.sequence!==x.sequence)fail();
    if(g.on){const ok=await read(tx,doc('gateOk/'+p.uid));if(g.pin!==rt.pin||!ok||ok.pin!==g.pin)fail();}
    const access=acceptedVpnAuthority({subject:p.uid,account:a,rawControl:control,rawAuthority:authority,rawPolicy:policy,mirror:rt});if(!access||!committedAccess||Object.keys(access).some(k=>access[k]!==committedAccess[k])||d.authorityRevision!==access.revision||d.authorityGeneration!==access.generation)fail();
    if(x.op==='close'){if(d.session!==null||d.expiresAt!==0)fail();}else if(d.session!==x.session||d.authTime!==p.authTime||d.expiresAt<=clock())fail();
   });
   if(clock()<started||clock()-started>5000)fail();
  }
  await recheck();
  if(result.attestation){const body=freezeData(result.attestation);if(body.expiresAt<=clock())fail();const signature=await signAttestation(attestationBytes(body));if(!b64(signature,64,64)||body.expiresAt<=clock())fail();await recheck();if(body.expiresAt<=clock())fail();result={body:{...body},signature};}
  return result;
 }
 // Always redact adapter failures. The source contract has no request logging.
 async function handle(req){try{return await handleCore(req);}catch(e){const allowed=new Set(['permission-denied','unauthenticated','invalid-argument','aborted','resource-exhausted','failed-precondition']);fail(allowed.has(e?.code)?e.code:'permission-denied');}}
 return {handle};
}
function createProductionVpnSync(){fail('failed-precondition');}
module.exports={VPN_ACCOUNT_SYNC_SERVER_ENABLED,createProductionVpnSync,createVpnSyncDraft,commandBytes,attestationBytes};
