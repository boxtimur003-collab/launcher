'use strict';
/** Review-only single-store permission/Gate CAS. NO entrypoint, no auth adapter, no migration writer. */
const {randomBytes}=require('node:crypto');
const VPN_AUTHORITY_WRITER_ENABLED=false;
const CONTROL='vpnSyncAuthorityControl/current',OWNER_FENCE='vpnSyncAuthorityControl/ownerFence',MIGRATION='vpnSyncAuthorityControl/migrationReceipt';
const FLAGS=['voice','camera','screen','vpn'];
const uid=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(x)&&!/^__.*__$/.test(x);
const gen=x=>typeof x==='string'&&/^[a-f0-9]{32}$/.test(x);
const rev=x=>Number.isSafeInteger(x)&&x>=1&&x<Number.MAX_SAFE_INTEGER;
const nullablePair=(r,g)=>r===0&&g===null||rev(r)&&gen(g);
const fail=()=>{throw Error('VPN authority unavailable');};
function data(x,keys){if(!x||typeof x!=='object'||Array.isArray(x)||![Object.prototype,null].includes(Object.getPrototypeOf(x)))return null;const k=Reflect.ownKeys(x);if(k.length!==keys.length||keys.some(n=>!k.includes(n)))return null;const out={};for(const name of keys){const d=Object.getOwnPropertyDescriptor(x,name);if(!d||!d.enumerable||!Object.hasOwn(d,'value'))return null;out[name]=d.value;}return Object.freeze(out);}
function own(x,k){const d=x&&Object.getOwnPropertyDescriptor(x,k);if(!d||!Object.hasOwn(d,'value'))fail();return d.value;}
const time=x=>Number.isSafeInteger(x)&&x>0;
function control(raw){const c=data(raw,['v','revision','generation','phase','updatedAt']);return c&&c.v===1&&rev(c.revision)&&gen(c.generation)&&['denied','ready'].includes(c.phase)&&time(c.updatedAt)?c:null;}
function policy(raw,subject){const p=data(raw,['v','subjectUid','revision','generation','updatedAt','allowed']);if(!p||p.v!==1||p.subjectUid!==subject||!rev(p.revision)||!gen(p.generation)||!time(p.updatedAt))return null;const allowed=data(p.allowed,FLAGS);if(!allowed||Object.values(allowed).some(v=>typeof v!=='boolean'))return null;return Object.freeze({...p,allowed});}
function authority(raw,subject){const a=data(raw,['v','uid','revision','generation','gateRevision','gateGeneration','gateOpen','vpnAllowed','capabilityRevision','capabilityGeneration','capabilityUpdatedAt']);return a&&a.v===1&&a.uid===subject&&rev(a.revision)&&gen(a.generation)&&rev(a.gateRevision)&&gen(a.gateGeneration)&&typeof a.gateOpen==='boolean'&&typeof a.vpnAllowed==='boolean'&&rev(a.capabilityRevision)&&gen(a.capabilityGeneration)&&time(a.capabilityUpdatedAt)?a:null;}
const paths=subject=>{if(!uid(subject))fail();const root='vpnSyncAccounts/'+subject;return {account:root,authority:root+'/authority/current',policy:root+'/authority/policy',grant:root+'/authority/grantReceipt'};};
/** Broker must read all three records in the SAME transaction as ciphertext CAS.
 * Global denial invalidates every account without a fan-out write. Exact policy is
 * the accepted authoritative Firestore record, not an ordinary RTDB mirror. */
function acceptedVpnAuthority({subject,account,rawControl,rawAuthority,rawPolicy,mirror}){
 const c=control(rawControl),a=authority(rawAuthority,subject),p=policy(rawPolicy,subject);
 if(!c||c.phase!=='ready'||!a||!p||!account||account.uid!==subject||account.enabled!==true||a.gateOpen!==true||a.vpnAllowed!==true||p.allowed.vpn!==true)return null;
 if(a.gateRevision!==c.revision||a.gateGeneration!==c.generation||a.capabilityRevision!==p.revision||a.capabilityGeneration!==p.generation||a.capabilityUpdatedAt!==p.updatedAt||account.authorityRevision!==a.revision||account.authorityGeneration!==a.generation)return null;
 // Mirror mismatch denies even if authority grants; only the trusted migrated
 // Firestore authority may grant, never mirror alone. This is not cross-store atomic.
 if(!mirror||mirror.capabilityRevision!==p.revision||mirror.capabilityGeneration!==p.generation||mirror.capabilityUpdatedAt!==p.updatedAt)return null;
 return Object.freeze({revision:a.revision,generation:a.generation,gateRevision:c.revision,gateGeneration:c.generation});
}
function createProductionVpnAuthorityWriter(){fail();}
/** Test fixture only: trusted owner identity/auth-fence, migration and grant receipt writers
 * must be separately implemented. Default production constructor throws unconditionally. */
function createVpnAuthorityWriterFixture({auth,firestore,pinnedOwnerUid,pinnedOwnerEmail,clock=()=>Date.now()}){
 if(!uid(pinnedOwnerUid)||typeof pinnedOwnerEmail!=='string'||pinnedOwnerEmail.length>254||!pinnedOwnerEmail.includes('@'))fail();
 const doc=s=>firestore.doc(s),read=async(tx,p)=>{const s=await tx.get(doc(p));return s.exists?s.data():null;};
 async function actor(snapshot,now){
  const t=await auth.verifyIdToken(snapshot.bearer,true);const who=own(t,'uid'),email=own(t,'email'),verified=own(t,'email_verified'),authTime=own(t,'auth_time'),exp=own(t,'exp'),fb=own(t,'firebase');
  if(who!==pinnedOwnerUid||snapshot.ownerUid!==who||email!==pinnedOwnerEmail||verified!==true||own(fb,'sign_in_provider')!=='google.com'||t.timorWorker===true||!time(authTime)||authTime*1000>now||now-authTime*1000>300000||!time(exp)||exp*1000<=now)fail();
  const u=await auth.getUser(who);if(!u||u.uid!==who||u.email!==email||u.emailVerified!==true||u.disabled!==false||!Array.isArray(u.providerData)||!u.providerData.some(p=>p.providerId==='google.com')||u.customClaims?.timorWorker===true)fail();
  return Object.freeze({uid:who,authTime,exp});
 }
 function snapshot(raw){
  const x=own(raw,'data'),op=own(x,'operation'),ownerUid=own(raw,'ownerUid'),bearer=own(raw,'bearer');
  if(!['denyGlobal','readyGlobal','setSubject'].includes(op)||!uid(ownerUid)||typeof bearer!=='string'||bearer.length>8192||!/^[A-Za-z0-9_.-]+$/.test(bearer))fail();
  const keys=['operation','expectedControlRevision','expectedControlGeneration','ownerFenceGeneration'];
  if(op==='setSubject')keys.push('subjectUid','expectedAuthorityRevision','expectedAuthorityGeneration','expectedPolicyRevision','expectedPolicyGeneration','gateOpen','vpnAllowed');
  const y=data(x,keys);if(!y||!rev(y.expectedControlRevision)||!gen(y.expectedControlGeneration)||!gen(y.ownerFenceGeneration))fail();
  if(op==='setSubject'&&(!uid(y.subjectUid)||!nullablePair(y.expectedAuthorityRevision,y.expectedAuthorityGeneration)||!rev(y.expectedPolicyRevision)||!gen(y.expectedPolicyGeneration)||typeof y.gateOpen!=='boolean'||typeof y.vpnAllowed!=='boolean'))fail();
  return Object.freeze({ownerUid,bearer,request:y});
 }
 function ownerFence(raw,p,x,now){const f=data(raw,['v','uid','authTime','generation','enabled','expiresAt']);return f&&f.v===1&&f.uid===p.uid&&f.authTime===p.authTime&&f.generation===x.ownerFenceGeneration&&f.enabled===true&&time(f.expiresAt)&&f.expiresAt>now&&f.expiresAt<=now+30000;}
 function migrationReceipt(raw,c,now){const m=data(raw,['v','controlRevision','controlGeneration','expiresAt','legacyWritesDenied','authoritativeWriter','oldClientsDenied','trustedHostVerified']);return m&&m.v===1&&m.controlRevision===c.revision&&m.controlGeneration===c.generation&&time(m.expiresAt)&&m.expiresAt>now&&m.expiresAt<=now+30000&&m.legacyWritesDenied===true&&m.authoritativeWriter===true&&m.oldClientsDenied===true&&m.trustedHostVerified===true;}
 function gateReceipt(raw,c,x,p,now){const g=data(raw,['v','subjectUid','controlRevision','controlGeneration','authorityRevision','authorityGeneration','policyRevision','policyGeneration','expiresAt','acceptedGate','approvedVpn','subjectAuthTime','subjectSession','enrollmentGeneration']);return g&&g.v===1&&g.subjectUid===x.subjectUid&&g.controlRevision===c.revision&&g.controlGeneration===c.generation&&g.authorityRevision===x.expectedAuthorityRevision&&g.authorityGeneration===x.expectedAuthorityGeneration&&g.policyRevision===p.revision&&g.policyGeneration===p.generation&&time(g.expiresAt)&&g.expiresAt>now&&g.expiresAt<=now+30000&&g.acceptedGate===true&&g.approvedVpn===true&&time(g.subjectAuthTime)&&g.subjectAuthTime*1000<=now&&now-g.subjectAuthTime*1000<=300000&&gen(g.subjectSession)&&gen(g.enrollmentGeneration);}
 async function mutate(raw){
  const started=clock(),snap=snapshot(raw),p=await actor(snap,started),x=snap.request;
  if(x.operation==='setSubject'&&x.gateOpen&&x.vpnAllowed){const u=await auth.getUser(x.subjectUid);if(!u||u.uid!==x.subjectUid||u.disabled!==false||u.emailVerified!==true||u.customClaims?.timorWorker===true)fail();}
  return firestore.runTransaction(async tx=>{
   const now=clock();if(!time(now)||now<started||now-started>5000||p.exp*1000<=now)fail();
   // External Auth cannot be atomic with Firestore. This trusted short owner fence
   // and all per-user/global state must be maintained by a future authoritative host.
   const [cRaw,fRaw,deleted]=await Promise.all([read(tx,CONTROL),read(tx,OWNER_FENCE),read(tx,'deletedAccounts/'+p.uid)]),c=control(cRaw);
   if(deleted||!c||c.revision!==x.expectedControlRevision||c.generation!==x.expectedControlGeneration||!ownerFence(fRaw,p,x,now)||now<c.updatedAt)fail();
   if(x.operation!=='setSubject'){
    if(c.revision>=Number.MAX_SAFE_INTEGER-1)fail();
    // Deny is always a new global epoch. Ready requires prior deny plus a separate,
    // one-use authenticated host migration receipt. No caller-supplied booleans authorize it.
    if(x.operation==='readyGlobal'){if(c.phase!=='denied'||!migrationReceipt(await read(tx,MIGRATION),c,now))fail();tx.delete(doc(MIGRATION));}
    const next={v:1,revision:c.revision+1,generation:randomBytes(16).toString('hex'),phase:x.operation==='denyGlobal'?'denied':'ready',updatedAt:now};tx.set(doc(CONTROL),next);return Object.freeze(next);
   }
   const q=paths(x.subjectUid);const [account,oldRaw,policyRaw,subjectDeleted,receipt]=await Promise.all([read(tx,q.account),read(tx,q.authority),read(tx,q.policy),read(tx,'deletedAccounts/'+x.subjectUid),read(tx,q.grant)]),old=oldRaw===null?null:authority(oldRaw,x.subjectUid),prior=policy(policyRaw,x.subjectUid);
   if(!account||account.uid!==x.subjectUid||oldRaw!==null&&!old||!prior||prior.revision!==x.expectedPolicyRevision||prior.generation!==x.expectedPolicyGeneration||now<prior.updatedAt)fail();
   if((old?.revision??0)!==x.expectedAuthorityRevision||(old?.generation??null)!==x.expectedAuthorityGeneration||account.authorityRevision!==x.expectedAuthorityRevision||account.authorityGeneration!==x.expectedAuthorityGeneration)fail();
   const grant=x.gateOpen&&x.vpnAllowed;
   if(prior.revision>=Number.MAX_SAFE_INTEGER-1||x.expectedAuthorityRevision>=Number.MAX_SAFE_INTEGER-1)fail();
   if(grant&&(subjectDeleted||account.enabled!==true||c.phase!=='ready'||!gateReceipt(receipt,c,x,prior,now)||own(receipt,'enrollmentGeneration')!==account.generation))fail();
   // Deny-first: current Gate/permission and accepted generation change together;
   // active device leases lose authority identity without enumerating devices or
   // touching ciphertext/tombstones. No old profile is implicitly resurrected.
   const nextPolicy={v:1,subjectUid:x.subjectUid,revision:prior.revision+1,generation:randomBytes(16).toString('hex'),updatedAt:now,allowed:{...prior.allowed,vpn:x.vpnAllowed}};
   const next={v:1,uid:x.subjectUid,revision:x.expectedAuthorityRevision+1,generation:randomBytes(16).toString('hex'),gateRevision:c.revision,gateGeneration:c.generation,gateOpen:x.gateOpen,vpnAllowed:x.vpnAllowed,capabilityRevision:nextPolicy.revision,capabilityGeneration:nextPolicy.generation,capabilityUpdatedAt:now};
   if(receipt!==null)tx.delete(doc(q.grant));tx.set(doc(q.policy),nextPolicy);tx.set(doc(q.authority),next);tx.update(doc(q.account),{authorityRevision:next.revision,authorityGeneration:next.generation});return Object.freeze(next);
  });
 }
 return Object.freeze({async mutate(raw){try{return await mutate(raw);}catch{fail();}}});
}
module.exports={VPN_AUTHORITY_WRITER_ENABLED,CONTROL,OWNER_FENCE,MIGRATION,paths,acceptedVpnAuthority,createProductionVpnAuthorityWriter,createVpnAuthorityWriterFixture};
