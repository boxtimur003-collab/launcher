'use strict';
// Dormant Firestore transaction port. No service registration, app initialization,
// credentials, endpoints, production composition or user data access.
const {createPublicKey}=require('node:crypto');
const {paths,CONTROL,OWNER_FENCE,VPN_AUTHORITY_WRITER_ENABLED}=require('./vpn-account-authority-draft.cjs');
const {deviceId,PRODUCTION_PROVIDER_V2_ENABLED}=require('./vpn-provider-authority-v2-draft.cjs');
const {PRODUCTION_PROVIDER_APPROVAL_ENABLED}=require('./vpn-provider-approval-v2-draft.cjs');
const {PRODUCTION_PROVIDER_REVIEW_ENABLED}=require('./vpn-provider-review-v2-draft.cjs');
const PRODUCTION_PROVIDER_FIRESTORE_ENABLED=false;
const fail=()=>{throw Error('VPN provider Firestore draft unavailable');};
const id=x=>typeof x==='string'&&/^[a-f0-9]{32}$/.test(x);
const uid=x=>typeof x==='string'&&/^synthetic-[A-Za-z0-9_-]{1,100}$/.test(x);
const hash=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const seq=x=>Number.isSafeInteger(x)&&x>=0&&x<Number.MAX_SAFE_INTEGER;
const object=x=>x&&typeof x==='object'&&!Array.isArray(x);
const fields=(x,ks)=>object(x)&&Object.keys(x).length===ks.length&&ks.every(k=>Object.hasOwn(x,k))?x:null;
function createProductionProviderFirestorePort(){fail();}
function createProviderFirestorePortDraft({firestore,subjectUid,ownerUid,profileId,deviceKeyId}){
 // Source adapter deliberately refuses non-synthetic bindings, even if imported.
 // The injected instance must be a loopback demo Firestore emulator, never live.
 if(!firestore||!uid(subjectUid)||!uid(ownerUid)||!id(profileId)||!hash(deviceKeyId)||VPN_AUTHORITY_WRITER_ENABLED!==false||PRODUCTION_PROVIDER_V2_ENABLED!==false||PRODUCTION_PROVIDER_APPROVAL_ENABLED!==false||PRODUCTION_PROVIDER_REVIEW_ENABLED!==false)fail();
 const project=firestore.projectId;
 if(typeof project!=='string'||!/^demo-vpn-provider-[a-z0-9-]+$/.test(project)||!/^127\.0\.0\.1:[0-9]{1,5}$/.test(process.env.FIRESTORE_EMULATOR_HOST??''))fail();
 const root='vpnSyncAccounts/'+subjectUid,a=paths(subjectUid),doc=p=>firestore.doc(p);
 const refs={account:doc(a.account),authority:doc(a.authority),policy:doc(a.policy),control:doc(CONTROL),ownerFence:doc(OWNER_FENCE),ownerDeleted:doc('deletedAccounts/'+ownerUid),subjectDeleted:doc('deletedAccounts/'+subjectUid),profile:doc(root+'/profiles/'+profileId),approval:doc(root+'/providerV2/approval'),review:doc(root+'/providerV2/review'),reviewBinding:doc(root+'/providerV2/reviewBinding'),classifierProof:doc(root+'/providerV2Proofs/'+profileId),ownerSession:doc('vpnSyncAuthorityControl/providerReviewOwnerSession'),mirror:doc(root+'/providerV2/mirror'),device:doc(root+'/providerV2Devices/'+deviceKeyId)};
 const read=async(tx,ref)=>{const s=await tx.get(ref);return s.exists?s.data():null;};
 const projectRead=async(tx,ref,mask)=>{const [s]=await tx.getAll(ref,{fieldMask:mask});return s.exists?s.data():null;};
 async function snapshot(tx,includeOwner=false){
  // Complete reads before any writes. Existing account/profile fields projected;
  // no ciphertext, recovery envelope, raw profile, or unrelated account data.
  const [account,authority,policy,control,subjectDeleted,profile,providerApproval,mirrorRaw,deviceRaw]=await Promise.all([
   projectRead(tx,refs.account,['uid','enabled','keyId','generation','authorityRevision','authorityGeneration']),read(tx,refs.authority),read(tx,refs.policy),read(tx,refs.control),
   projectRead(tx,refs.subjectDeleted,['uid']),projectRead(tx,refs.profile,['uid','profileId','revision','keyId','tombstone']),read(tx,refs.approval),read(tx,refs.mirror),includeOwner?Promise.resolve(null):read(tx,refs.device)
  ]);
  if(!account||account.uid!==subjectUid||profile!==null&&(profile.uid!==subjectUid||profile.profileId!==profileId||!seq(profile.revision)||profile.revision===0||!id(profile.keyId)||typeof profile.tombstone!=='boolean'))fail();
  // Mirror is future server-only receipt. Missing/mismatched mirror cannot grant.
  const mr=fields(mirrorRaw,['v','uid','capabilityRevision','capabilityGeneration','capabilityUpdatedAt']);
  const mirror=mr&&mr.v===2&&mr.uid===subjectUid?{capabilityRevision:mr.capabilityRevision,capabilityGeneration:mr.capabilityGeneration,capabilityUpdatedAt:mr.capabilityUpdatedAt}:null;
  const d=fields(deviceRaw,['v','uid','authTime','authEpoch','session','deviceKeyId','generation','sequence','revoked','publicDer']);
  let device=null;
  if(d&&d.v===2&&d.uid===subjectUid&&d.deviceKeyId===deviceKeyId&&typeof d.publicDer==='string'&&/^[A-Za-z0-9+/]+={0,2}$/.test(d.publicDer)&&d.publicDer.length<=256){
   const b=Buffer.from(d.publicDer,'base64');if(b.toString('base64')!==d.publicDer)fail();const publicKey=createPublicKey({key:b,type:'spki',format:'der'});if(deviceId(publicKey)!==deviceKeyId)fail();
   const {publicDer,...rest}=d;void publicDer; // intentionally omit raw DER from returned device snapshot
   device={...rest,publicKey};
  }
  const profileMetadata=profile?{uid:profile.uid,profileId:profile.profileId,profileRevision:profile.revision,keyId:profile.keyId,tombstone:profile.tombstone}:null;
  const profileView=profile?{profileId:profile.profileId,profileRevision:profile.revision,keyId:profile.keyId,tombstone:profile.tombstone}:null;
  const base={account,authority,policy,control,subjectDeleted:subjectDeleted!==null,profileMetadata,profile:profileView,providerApproval,mirror,device};
  // Markers are missing => not deleted; existing doc => deleted.
  if(includeOwner){const [ownerFence,ownerDeleted,providerReview,reviewBinding,ownerSession]=await Promise.all([read(tx,refs.ownerFence),projectRead(tx,refs.ownerDeleted,['uid']),read(tx,refs.review),read(tx,refs.reviewBinding),read(tx,refs.ownerSession)]);return {...base,ownerFence,ownerDeleted:ownerDeleted!==null,providerReview,reviewBinding,ownerSession};}
  return base;
 }
 function transact(who,which,plan){
  if(who!==subjectUid||which!==profileId||typeof plan!=='function')fail();
  return firestore.runTransaction(async tx=>{
   const s=await snapshot(tx,true),p=plan(s),g=p?.approval;
   if(!p||p.consumeReview!==true||!g||g.v!==2||g.uid!==subjectUid||g.profileId!==profileId||!id(g.grantGeneration)||!seq(g.grantRevision)||g.grantRevision!==(s.providerApproval?.grantRevision??0)+1||typeof g.enabled!=='boolean'||(g.enabled&&(s.providerReview===null||s.reviewBinding===null)))fail();
   if(g.enabled){
    const b=s.reviewBinding;if(!id(b?.proofId)||!hash(b.reviewHash))fail();
    const marker=await read(tx,doc(root+'/providerV2ProofUses/'+b.proofId));
    if(!fields(marker,['v','uid','proofId','profileId','reviewHash','ownerSession','ownerAuthEpoch'])||marker.v!==2||marker.uid!==subjectUid||marker.profileId!==profileId||marker.proofId!==b.proofId||marker.reviewHash!==b.reviewHash||marker.ownerSession!==b.ownerSession||marker.ownerAuthEpoch!==b.ownerAuthEpoch)fail();
   }
   const gen=doc(root+'/providerV2Generations/'+g.grantGeneration),rev=doc(root+'/providerV2Revisions/'+String(g.grantRevision));
   const [oldGen,oldRev]=await Promise.all([read(tx,gen),read(tx,rev)]);if(oldGen!==null||oldRev!==null)fail();
   tx.create(gen,{v:2,uid:subjectUid,generation:g.grantGeneration,revision:g.grantRevision});tx.create(rev,{v:2,uid:subjectUid,generation:g.grantGeneration,revision:g.grantRevision});
   tx.set(refs.approval,g);tx.delete(refs.review);tx.delete(refs.reviewBinding);return g;
  });
 }
 function reviewTransact(who,which,plan){
  if(who!==subjectUid||which!==profileId||typeof plan!=='function')fail();
  return firestore.runTransaction(async tx=>{
   const [s,classifierProof]=await Promise.all([snapshot(tx,true),read(tx,refs.classifierProof)]);
   const p=plan({...s,classifierProof}),r=p?.review,b=p?.binding;
   if(!p||p.consumeProof!==true||!id(p.proofId)||classifierProof?.body?.proofId!==p.proofId||!r||r.v!==2||r.uid!==subjectUid||r.profileId!==profileId||!b||b.v!==2||b.uid!==subjectUid||b.proofId!==p.proofId)fail();
   const used=doc(root+'/providerV2ProofUses/'+p.proofId);
   if(await read(tx,used)!==null)fail();
   if(p.replacedProofId===null){if(s.providerReview!==null||s.reviewBinding!==null)fail();}
   else{
    if(!id(p.replacedProofId)||s.reviewBinding?.proofId!==p.replacedProofId||!s.providerReview||s.providerReview.expiresAt!==s.reviewBinding.expiresAt)fail();
    const old=await read(tx,doc(root+'/providerV2ProofUses/'+p.replacedProofId));
    if(!old||old.uid!==subjectUid||old.profileId!==profileId||old.reviewHash!==s.reviewBinding.reviewHash)fail();
   }
   tx.create(used,{v:2,uid:subjectUid,proofId:p.proofId,profileId,reviewHash:b.reviewHash,ownerSession:b.ownerSession,ownerAuthEpoch:b.ownerAuthEpoch});
   if(p.replacedProofId===null){tx.create(refs.review,r);tx.create(refs.reviewBinding,b);}else{tx.set(refs.review,r);tx.set(refs.reviewBinding,b);}
   tx.delete(refs.classifierProof);
   return Object.freeze({providerId:r.providerId,expiresAt:r.expiresAt});
  });
 }
 function cas(c,plan){
  if(c?.uid!==subjectUid||c.profileId!==profileId||c.deviceKeyId!==deviceKeyId||typeof plan!=='function')fail();
  return firestore.runTransaction(async tx=>{
   const s=await snapshot(tx),d=s.device;
   if(!d||d.revoked!==false||!seq(c.sequence)||!seq(d.sequence)||c.sequence!==d.sequence+1||c.generation!==d.generation||c.session!==d.session||c.authEpoch!==d.authEpoch)fail();
   const b=plan(s);if(!b||b.uid!==subjectUid||b.profileId!==profileId||b.sequence!==c.sequence)fail();
   tx.update(refs.device,{sequence:c.sequence});return b;
  });
 }
 function readCommitted(){return firestore.runTransaction(tx=>snapshot(tx));}
 return Object.freeze({transact,reviewTransact,cas,readCommitted});
}
module.exports={PRODUCTION_PROVIDER_FIRESTORE_ENABLED,createProductionProviderFirestorePort,createProviderFirestorePortDraft};
