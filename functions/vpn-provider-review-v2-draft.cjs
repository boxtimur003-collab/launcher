'use strict';
// Trusted metadata review source, synthetic-only. Never accepts raw profile material.
const {createHash,verify}=require('node:crypto');
const {deviceId,PROVIDERS}=require('./vpn-provider-authority-v2-draft.cjs');
const {acceptedVpnAuthority,VPN_AUTHORITY_WRITER_ENABLED}=require('./vpn-account-authority-draft.cjs');
const PRODUCTION_PROVIDER_REVIEW_ENABLED=false;
const fail=()=>{throw Error('VPN provider review unavailable');};
const id=x=>typeof x==='string'&&/^[a-f0-9]{32}$/.test(x);
const uid=x=>typeof x==='string'&&/^synthetic-[A-Za-z0-9_-]{1,100}$/.test(x);
const hash=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const n=x=>Number.isSafeInteger(x)&&x>0&&x<Number.MAX_SAFE_INTEGER;
const pair=(r,g)=>r===0&&g===null||n(r)&&id(g);
const same=(a,b,ks)=>!!a&&!!b&&ks.every(k=>a[k]===b[k]);
function exact(v,ks){if(!v||typeof v!=='object'||Array.isArray(v)||![Object.prototype,null].includes(Object.getPrototypeOf(v)))return null;const k=Reflect.ownKeys(v);if(k.length!==ks.length||ks.some(x=>!k.includes(x)))return null;const out={};for(const x of ks){const d=Object.getOwnPropertyDescriptor(v,x);if(!d||!d.enumerable||!Object.hasOwn(d,'value'))return null;out[x]=d.value;}return Object.freeze(out);}
const REQUEST=['subjectUid','ownerFenceGeneration','expectedControlRevision','expectedControlGeneration','authorityRevision','authorityGeneration','grantRevision','grantGeneration','profileId','profileRevision','keyId'];
const PROFILE=['profileId','profileRevision','keyId'];
const AUTHORITY=['authorityRevision','authorityGeneration'];
const GRANT=['grantRevision','grantGeneration'];
const OWNER=['uid','authTime','session','authEpoch'];
const OWNER_RECORD=['v',...OWNER,'fenceGeneration','enabled','expiresAt'];
const REVIEW=['v','uid','ownerUid','ownerAuthTime','ownerFenceGeneration','controlRevision','controlGeneration',...AUTHORITY,...GRANT,'providerId',...PROFILE,'expiresAt','approved'];
const PROOF=['v','proofId','uid','ownerUid','ownerAuthTime','ownerSession','ownerAuthEpoch','ownerFenceGeneration','controlRevision','controlGeneration',...AUTHORITY,...GRANT,...PROFILE,'protocol','transport','security','issuedAt','expiresAt'];
const BINDING=['v','uid','ownerUid','ownerAuthTime','ownerSession','ownerAuthEpoch','ownerFenceGeneration','proofId','reviewHash','expiresAt'];
const bytes=(domain,fields,b)=>Buffer.from(JSON.stringify([domain,...fields.map(k=>b[k])]),'utf8');
const proofBytes=b=>bytes('timor/vpn/provider-metadata-proof/v2',PROOF,b);
const reviewHash=r=>createHash('sha256').update(bytes('timor/vpn/provider-review/v2',REVIEW,r)).digest('hex');
const sig=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{86}$/.test(x)&&Buffer.from(x,'base64url').length===64&&Buffer.from(x,'base64url').toString('base64url')===x;
function classifyTrustedMetadata({protocol,transport,security}){
 // Only combinations previously accepted by pinned official schema checks.
 if(protocol==='vless'&&['tcp','grpc'].includes(transport)&&['tls','reality'].includes(security))return 'sing-box-1.14.11';
 if(protocol==='vless'&&transport==='xhttp'&&['tls','reality'].includes(security))return 'xray-26.12.22';
 if(protocol==='hysteria'&&transport==='hysteria'&&security==='tls'||protocol==='hysteria2'&&transport==='hysteria2'&&security==='tls')return 'sing-box-1.14.11';
 return null;
}
function currentOwnerSession(raw,record,p,f,now){
 const x=exact(raw,OWNER),r=exact(record,OWNER_RECORD);
 return x&&r&&r.v===2&&x.uid===p.uid&&x.authTime===p.authTime&&id(x.session)&&id(x.authEpoch)&&same(x,r,OWNER)&&r.fenceGeneration===f.generation&&r.enabled===true&&n(r.expiresAt)&&r.expiresAt>now&&r.expiresAt<=now+30000?x:null;
}
function validReviewBinding(raw,review,owner,session,fence,now){
 const b=exact(raw,BINDING),r=exact(review,REVIEW);
 return !!(b&&r&&b.v===2&&b.uid===r.uid&&b.ownerUid===owner.uid&&b.ownerAuthTime===owner.authTime&&b.ownerSession===session.session&&b.ownerAuthEpoch===session.authEpoch&&b.ownerFenceGeneration===fence.generation&&id(b.proofId)&&hash(b.reviewHash)&&b.reviewHash===reviewHash(r)&&b.expiresAt===r.expiresAt&&b.expiresAt>now);
}
function createProductionProviderReviewIssuer(){fail();}
function createProviderReviewIssuerDraft({auth,store,readTrustedOwnerSession,pinnedOwnerUid,pinnedOwnerEmail,metadataPublicKey,metadataPinSha256,clock=()=>Date.now()}){
 if(VPN_AUTHORITY_WRITER_ENABLED!==false||!uid(pinnedOwnerUid)||typeof pinnedOwnerEmail!=='string'||!pinnedOwnerEmail.endsWith('@example.invalid')||!auth||!store||typeof readTrustedOwnerSession!=='function'||!hash(metadataPinSha256)||deviceId(metadataPublicKey)!==metadataPinSha256)fail();
 function input(raw){const e=exact(raw,['bearer','data']),x=e&&exact(e.data,REQUEST);if(!x||typeof e.bearer!=='string'||!e.bearer.length||e.bearer.length>8192||!/^[A-Za-z0-9_.-]+$/.test(e.bearer)||!uid(x.subjectUid)||!id(x.ownerFenceGeneration)||!n(x.expectedControlRevision)||!id(x.expectedControlGeneration)||!n(x.authorityRevision)||!id(x.authorityGeneration)||!pair(x.grantRevision,x.grantGeneration)||!id(x.profileId)||!n(x.profileRevision)||!id(x.keyId))fail();return {bearer:e.bearer,x};}
 async function actor(bearer,now){
  const t=await auth.verifyIdToken(bearer,true);
  if(!t||t.uid!==pinnedOwnerUid||t.email!==pinnedOwnerEmail||t.email_verified!==true||t.firebase?.sign_in_provider!=='google.com'||t.timorWorker===true||!n(t.auth_time)||t.auth_time*1000>now||now-t.auth_time*1000>300000||!n(t.exp)||t.exp*1000<=now)fail();
  const u=await auth.getUser(pinnedOwnerUid);
  if(!u||u.uid!==pinnedOwnerUid||u.email!==pinnedOwnerEmail||u.emailVerified!==true||u.disabled!==false||u.customClaims?.timorWorker===true||!Array.isArray(u.providerData)||!u.providerData.some(p=>p.providerId==='google.com'))fail();
  return Object.freeze({uid:t.uid,authTime:t.auth_time,exp:t.exp});
 }
 async function issue(raw){
  const started=clock(),{bearer,x}=input(raw);if(!n(started))fail();
  const p=await actor(bearer,started),subject=await auth.getUser(x.subjectUid);
  if(!subject||subject.uid!==x.subjectUid||subject.disabled!==false||subject.emailVerified!==true||subject.customClaims?.timorWorker===true)fail();
  const trusted=await readTrustedOwnerSession();
  return store.reviewTransact(x.subjectUid,x.profileId,s=>{
   const now=clock();if(!n(now)||now<started||now-started>5000||p.exp*1000<=now||!s||s.ownerDeleted!==false||s.subjectDeleted!==false)fail();
   let replacedProofId=null;if(s.providerReview!==null||s.reviewBinding!==null){const prior=exact(s.providerReview,REVIEW),binding=exact(s.reviewBinding,BINDING);if(!prior||!binding||prior.v!==2||binding.v!==2||prior.uid!==x.subjectUid||binding.uid!==x.subjectUid||!id(binding.proofId)||binding.reviewHash!==reviewHash(prior)||!n(prior.expiresAt)||binding.expiresAt!==prior.expiresAt||prior.expiresAt>now)fail();replacedProofId=binding.proofId;}
   const f=exact(s.ownerFence,['v','uid','authTime','generation','enabled','expiresAt']);
   if(!f||f.v!==1||f.uid!==p.uid||f.authTime!==p.authTime||f.generation!==x.ownerFenceGeneration||f.enabled!==true||!n(f.expiresAt)||f.expiresAt<=now||f.expiresAt>now+30000)fail();
   const session=currentOwnerSession(trusted,s.ownerSession,p,f,now);if(!session)fail();
   const a=acceptedVpnAuthority({subject:x.subjectUid,account:s.account,rawControl:s.control,rawAuthority:s.authority,rawPolicy:s.policy,mirror:s.mirror});
   if(!a||s.control.revision!==x.expectedControlRevision||s.control.generation!==x.expectedControlGeneration||a.revision!==x.authorityRevision||a.generation!==x.authorityGeneration)fail();
   const profile=exact(s.profileMetadata,['uid',...PROFILE,'tombstone']);
   if(!profile||profile.uid!==x.subjectUid||profile.tombstone!==false||!same(profile,x,PROFILE)||profile.keyId!==s.account.keyId)fail();
   const old=s.providerApproval;
   if(old!==null&&(old?.v!==2||old.uid!==x.subjectUid||!n(old.grantRevision)||!id(old.grantGeneration)))fail();
   if((old?.grantRevision??0)!==x.grantRevision||(old?.grantGeneration??null)!==x.grantGeneration)fail();
   const packet=exact(s.classifierProof,['body','signature']),b=packet&&exact(packet.body,PROOF);
   if(!b||b.v!==2||!id(b.proofId)||b.uid!==x.subjectUid||b.ownerUid!==p.uid||b.ownerAuthTime!==p.authTime||b.ownerSession!==session.session||b.ownerAuthEpoch!==session.authEpoch||b.ownerFenceGeneration!==f.generation||b.controlRevision!==s.control.revision||b.controlGeneration!==s.control.generation||!same(b,x,[...AUTHORITY,...GRANT,...PROFILE])||!n(b.issuedAt)||b.issuedAt>now||!n(b.expiresAt)||b.expiresAt<=now||b.expiresAt-b.issuedAt>30000||!sig(packet.signature))fail();
   if(!verify('sha256',proofBytes(b),{key:metadataPublicKey,dsaEncoding:'ieee-p1363'},Buffer.from(packet.signature,'base64url')))fail();
   const providerId=classifyTrustedMetadata(b);if(!providerId||!PROVIDERS.includes(providerId))fail();
   const expiresAt=Math.min(b.expiresAt,f.expiresAt,s.ownerSession.expiresAt,p.exp*1000,now+30000);
   if(expiresAt<=now)fail();
   const r=Object.freeze({v:2,uid:x.subjectUid,ownerUid:p.uid,ownerAuthTime:p.authTime,ownerFenceGeneration:f.generation,controlRevision:s.control.revision,controlGeneration:s.control.generation,authorityRevision:x.authorityRevision,authorityGeneration:x.authorityGeneration,grantRevision:x.grantRevision,grantGeneration:x.grantGeneration,providerId,profileId:x.profileId,profileRevision:x.profileRevision,keyId:x.keyId,expiresAt,approved:true});
   const binding=Object.freeze({v:2,uid:x.subjectUid,ownerUid:p.uid,ownerAuthTime:p.authTime,ownerSession:session.session,ownerAuthEpoch:session.authEpoch,ownerFenceGeneration:f.generation,proofId:b.proofId,reviewHash:reviewHash(r),expiresAt});
   return Object.freeze({review:r,binding,consumeProof:true,proofId:b.proofId,replacedProofId});
  });
 }
 return Object.freeze({async issue(raw){try{return await issue(raw);}catch{fail();}}});
}
module.exports={PRODUCTION_PROVIDER_REVIEW_ENABLED,createProductionProviderReviewIssuer,createProviderReviewIssuerDraft,proofBytes,reviewHash,classifyTrustedMetadata,currentOwnerSession,validReviewBinding};
