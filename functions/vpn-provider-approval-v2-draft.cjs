'use strict';
// Fixture-only trusted-host contract. Never register or invoke from a renderer.
const {randomBytes}=require('node:crypto');
const {PROVIDERS,selection}=require('./vpn-provider-authority-v2-draft.cjs');
const {currentOwnerSession,validReviewBinding,PRODUCTION_PROVIDER_REVIEW_ENABLED}=require('./vpn-provider-review-v2-draft.cjs');
const PRODUCTION_PROVIDER_APPROVAL_ENABLED=false;
const fail=()=>{throw Error('VPN provider approval unavailable');};
const id=x=>typeof x==='string'&&/^[a-f0-9]{32}$/.test(x);
const uid=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(x)&&!/^__.*__$/.test(x);
const n=x=>Number.isSafeInteger(x)&&x>0&&x<Number.MAX_SAFE_INTEGER;
const provider=x=>PROVIDERS.includes(x);
function exact(v,ks){if(!v||typeof v!=='object'||Array.isArray(v)||![Object.prototype,null].includes(Object.getPrototypeOf(v)))return null;const k=Reflect.ownKeys(v);if(k.length!==ks.length||ks.some(x=>!k.includes(x)))return null;const out={};for(const x of ks){const d=Object.getOwnPropertyDescriptor(v,x);if(!d||!d.enumerable||!Object.hasOwn(d,'value'))return null;out[x]=d.value;}return Object.freeze(out);}
const same=(a,b,k)=>!!a&&!!b&&k.every(x=>a[x]===b[x]);
const pair=(r,g)=>r===0&&g===null||n(r)&&id(g);
const profileKeys=['profileId','profileRevision','keyId'];
const authorityKeys=['authorityRevision','authorityGeneration'];
const grantKeys=['grantRevision','grantGeneration'];
const requestKeys=['operation','subjectUid','ownerFenceGeneration','expectedControlRevision','expectedControlGeneration',...authorityKeys,...grantKeys,'providerId',...profileKeys];
const approvalKeys=['v','uid',...selection,'enabled'];
const reviewKeys=['v','uid','ownerUid','ownerAuthTime','ownerFenceGeneration','controlRevision','controlGeneration',...authorityKeys,...grantKeys,'providerId',...profileKeys,'expiresAt','approved'];
const ownerFenceKeys=['v','uid','authTime','generation','enabled','expiresAt'];
const metadataKeys=['uid','profileId','profileRevision','keyId','tombstone'];
function createProductionProviderApprovalWriter(){fail();}
function createProviderApprovalWriterDraft({auth,store,readTrustedOwnerSession,pinnedOwnerUid,pinnedOwnerEmail,clock=()=>Date.now(),random=()=>randomBytes(16).toString('hex')}){
 const {acceptedVpnAuthority,VPN_AUTHORITY_WRITER_ENABLED}=require('./vpn-account-authority-draft.cjs');if(VPN_AUTHORITY_WRITER_ENABLED!==false||PRODUCTION_PROVIDER_REVIEW_ENABLED!==false)fail();
 if(!uid(pinnedOwnerUid)||!/^synthetic-[A-Za-z0-9_-]{1,100}$/.test(pinnedOwnerUid)||typeof pinnedOwnerEmail!=='string'||pinnedOwnerEmail.length>254||!pinnedOwnerEmail.includes('@')||!auth||!store||typeof readTrustedOwnerSession!=='function'||typeof acceptedVpnAuthority!=='function')fail();
 function input(raw){const e=exact(raw,['bearer','data']),x=e&&exact(e.data,requestKeys);if(!x||typeof e.bearer!=='string'||!e.bearer.length||e.bearer.length>8192||!/^[A-Za-z0-9_.-]+$/.test(e.bearer)||!['approve','revoke'].includes(x.operation)||!uid(x.subjectUid)||!/^synthetic-[A-Za-z0-9_-]{1,100}$/.test(x.subjectUid)||!id(x.ownerFenceGeneration)||!n(x.expectedControlRevision)||!id(x.expectedControlGeneration)||!n(x.authorityRevision)||!id(x.authorityGeneration)||!pair(x.grantRevision,x.grantGeneration)||!provider(x.providerId)||!id(x.profileId)||!n(x.profileRevision)||!id(x.keyId))fail();return {bearer:e.bearer,x};}
 async function actor(bearer,now){
  const t=await auth.verifyIdToken(bearer,true);
  if(!t||t.uid!==pinnedOwnerUid||t.email!==pinnedOwnerEmail||t.email_verified!==true||t.firebase?.sign_in_provider!=='google.com'||t.timorWorker===true||!n(t.auth_time)||t.auth_time*1000>now||now-t.auth_time*1000>300000||!n(t.exp)||t.exp*1000<=now)fail();
  const u=await auth.getUser(pinnedOwnerUid);
  if(!u||u.uid!==pinnedOwnerUid||u.email!==pinnedOwnerEmail||u.emailVerified!==true||u.disabled!==false||u.customClaims?.timorWorker===true||!Array.isArray(u.providerData)||!u.providerData.some(p=>p.providerId==='google.com'))fail();
  return Object.freeze({uid:t.uid,authTime:t.auth_time,exp:t.exp});
 }
 async function mutate(raw){
  const started=clock(),{bearer,x}=input(raw);if(!n(started))fail();
  const p=await actor(bearer,started);
  const trustedSession=x.operation==='approve'?await readTrustedOwnerSession():null;
  if(x.operation==='approve'){const u=await auth.getUser(x.subjectUid);if(!u||u.uid!==x.subjectUid||u.disabled!==false||u.emailVerified!==true||u.customClaims?.timorWorker===true)fail();}
  // Port contract: read exact account, owner fence, control, authority, policy, mirror,
  // deleted markers, selected profile metadata, current singleton approval and one-use
  // review from one serializable transaction; write approval plus consume review atomically.
  // Never read ciphertext or secrets into this writer; metadata is server-derived.
  return store.transact(x.subjectUid,x.profileId,s=>{
   const now=clock();if(!n(now)||now<started||now-started>5000||p.exp*1000<=now||!s||s.ownerDeleted!==false)fail();
   const f=exact(s.ownerFence,ownerFenceKeys);
   if(!f||f.v!==1||f.uid!==p.uid||f.authTime!==p.authTime||f.generation!==x.ownerFenceGeneration||f.enabled!==true||!n(f.expiresAt)||f.expiresAt<=now||f.expiresAt>now+30000)fail();
   const control=s.control,a=s.authority,account=s.account;
   if(!control||control.revision!==x.expectedControlRevision||control.generation!==x.expectedControlGeneration||!['ready','denied'].includes(control.phase)||!n(control.updatedAt)||control.updatedAt>now||!a||a.uid!==x.subjectUid||a.revision!==x.authorityRevision||a.generation!==x.authorityGeneration||!account||account.uid!==x.subjectUid||account.authorityRevision!==x.authorityRevision||account.authorityGeneration!==x.authorityGeneration)fail();
   const old=s.providerApproval===null?null:exact(s.providerApproval,approvalKeys);
   if(s.providerApproval!==null&&(!old||old.v!==2||old.uid!==x.subjectUid||!n(old.grantRevision)||!id(old.grantGeneration)||!n(old.authorityRevision)||!id(old.authorityGeneration)||!provider(old.providerId)||!id(old.profileId)||!n(old.profileRevision)||!id(old.keyId)||typeof old.enabled!=='boolean'))fail();
   if((old?.grantRevision??0)!==x.grantRevision||(old?.grantGeneration??null)!==x.grantGeneration||x.grantRevision>=Number.MAX_SAFE_INTEGER-1)fail();
   const profile=exact(s.profileMetadata,metadataKeys);
   if(x.operation==='approve'){
    const accepted=acceptedVpnAuthority({subject:x.subjectUid,account,rawControl:control,rawAuthority:a,rawPolicy:s.policy,mirror:s.mirror});
    if(!accepted||accepted.revision!==x.authorityRevision||accepted.generation!==x.authorityGeneration||s.subjectDeleted!==false||!profile||profile.uid!==x.subjectUid||profile.tombstone!==false||!same(profile,x,profileKeys)||account.keyId!==profile.keyId)fail();
    const r=exact(s.providerReview,reviewKeys),session=currentOwnerSession(trustedSession,s.ownerSession,p,f,now);
    if(!session||!validReviewBinding(s.reviewBinding,r,p,session,f,now))fail();
    // Must originate in a reviewed, server-only profile classifier/import authority.
    // A caller can name desired provider, but never mint a review or pick its result.
    if(!r||r.v!==2||r.uid!==x.subjectUid||r.ownerUid!==p.uid||r.ownerAuthTime!==p.authTime||r.ownerFenceGeneration!==f.generation||r.controlRevision!==control.revision||r.controlGeneration!==control.generation||!same(r,x,[...authorityKeys,...grantKeys,'providerId',...profileKeys])||r.approved!==true||!n(r.expiresAt)||r.expiresAt<=now||r.expiresAt>now+30000)fail();
   }else{
    // Revocation preserves the last exact opaque identity and increments its grant
    // fence even when current authority denies, account is deleted or profile tombstoned.
    if(!old||!same(old,x,['providerId',...profileKeys]))fail();
   }
   const generation=random();if(!id(generation)||generation===x.grantGeneration)fail();
   const next=Object.freeze({v:2,uid:x.subjectUid,authorityRevision:x.authorityRevision,authorityGeneration:x.authorityGeneration,grantRevision:x.grantRevision+1,grantGeneration:generation,providerId:x.providerId,profileId:x.profileId,profileRevision:x.profileRevision,keyId:x.keyId,enabled:x.operation==='approve'});
   // CAS callback returns a plan, no external side effects; store must commit both
   // together, and retry against fresh snapshots on conflicts. Any prior review is
   // removed on revoke too; a deleted/tombstoned/mutated profile cannot resurrect.
   return Object.freeze({approval:next,consumeReview:true});
  });
 }
 return Object.freeze({async mutate(raw){try{return await mutate(raw);}catch{fail();}}});
}
module.exports={PRODUCTION_PROVIDER_APPROVAL_ENABLED,createProductionProviderApprovalWriter,createProviderApprovalWriterDraft};
