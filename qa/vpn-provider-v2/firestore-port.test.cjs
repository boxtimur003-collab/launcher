'use strict';
/* global console, process, require */
/* eslint @typescript-eslint/no-require-imports: "off" */
// Standalone Node CommonJS QA fixture; require is intentional.

// Actual Firebase Admin Firestore on a loopback demo emulator only.
const assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs/promises');
const {generateKeyPairSync,sign,createHash}=require('node:crypto');
const [moduleRoot,adminRoot]=process.argv.slice(2);
const project='demo-vpn-provider-atomic';
if(!/^127\.0\.0\.1:[0-9]{1,5}$/.test(process.env.FIRESTORE_EMULATOR_HOST??''))throw Error('Loopback emulator required');
const adminRequire=require('node:module').createRequire(path.join(adminRoot,'package.json'));
const {initializeApp,deleteApp}=adminRequire('firebase-admin/app');
const {getFirestore}=adminRequire('firebase-admin/firestore');
const R=require(path.join(moduleRoot,'vpn-provider-review-v2-draft.cjs'));
const W=require(path.join(moduleRoot,'vpn-provider-approval-v2-draft.cjs')),C=require(path.join(moduleRoot,'vpn-provider-authority-v2-draft.cjs')),P=require(path.join(moduleRoot,'vpn-provider-firestore-v2-draft.cjs'));
const now=1800000000000,owner='synthetic-owner',subject='synthetic-subject',email='owner@example.invalid',id=x=>x.repeat(16);
const scope={authorityRevision:7,authorityGeneration:id('b1'),providerId:'xray-26.12.22',profileId:id('b3'),profileRevision:4,keyId:id('b4')};
const q={operation:'approve',subjectUid:subject,ownerFenceGeneration:id('a1'),expectedControlRevision:2,expectedControlGeneration:id('c1'),grantRevision:0,grantGeneration:null,...scope};
const token={uid:owner,email,email_verified:true,firebase:{sign_in_provider:'google.com'},auth_time:now/1000,exp:now/1000+60};
const authUser=(uid)=>({uid,email:uid===owner?email:'subject@example.invalid',emailVerified:true,disabled:false,providerData:[{providerId:'google.com'}]});
const auth={verifyIdToken:async(b,revoked)=>{if(b!=='synthetic-token'||revoked!==true)throw Error('auth');return token;},getUser:async who=>authUser(who)};
const identity={uid:subject,authTime:now/1000,authEpoch:id('aa'),expiresAt:now+60000},generation=id('ab'),session=id('11'),nonce=id('22');
const review=(x=q)=>({v:2,uid:subject,ownerUid:owner,ownerAuthTime:token.auth_time,ownerFenceGeneration:q.ownerFenceGeneration,controlRevision:2,controlGeneration:q.expectedControlGeneration,authorityRevision:x.authorityRevision,authorityGeneration:x.authorityGeneration,grantRevision:x.grantRevision,grantGeneration:x.grantGeneration,providerId:x.providerId,profileId:x.profileId,profileRevision:x.profileRevision,keyId:x.keyId,expiresAt:now+20000,approved:true});
const metadata=generateKeyPairSync('ec',{namedCurve:'prime256v1'}),wrongMetadata=generateKeyPairSync('ec',{namedCurve:'prime256v1'});
const ownerSession={uid:owner,authTime:token.auth_time,session:id('a2'),authEpoch:id('a3')};
const ownerSessionRecord={v:2,...ownerSession,fenceGeneration:q.ownerFenceGeneration,enabled:true,expiresAt:now+30000};
const proof=(x=q,changes={},key=metadata)=>{const body={v:2,proofId:id('f1'),uid:subject,ownerUid:owner,ownerAuthTime:token.auth_time,ownerSession:ownerSession.session,ownerAuthEpoch:ownerSession.authEpoch,ownerFenceGeneration:q.ownerFenceGeneration,controlRevision:2,controlGeneration:q.expectedControlGeneration,authorityRevision:x.authorityRevision,authorityGeneration:x.authorityGeneration,grantRevision:x.grantRevision,grantGeneration:x.grantGeneration,profileId:x.profileId,profileRevision:x.profileRevision,keyId:x.keyId,protocol:'vless',transport:'xhttp',security:'reality',issuedAt:now,expiresAt:now+20000,...changes};return {body,signature:sign('sha256',R.proofBytes(body),{key:key.privateKey,dsaEncoding:'ieee-p1363'}).toString('base64url')};};
const native=generateKeyPairSync('ec',{namedCurve:'prime256v1'}),service=generateKeyPairSync('ec',{namedCurve:'prime256v1'}),deviceKeyId=C.deviceId(native.publicKey);
const command=(seq=1)=>{const c={v:2,uid:subject,authTime:identity.authTime,authEpoch:identity.authEpoch,session,nonce,deviceKeyId,generation,sequence:seq,at:now,providerId:scope.providerId,profileId:scope.profileId,profileRevision:scope.profileRevision,keyId:scope.keyId};return {...c,signature:sign('sha256',C.commandBytes(c),{key:native.privateKey,dsaEncoding:'ieee-p1363'}).toString('base64url')};};
let count=0;const pass=x=>{console.log('PASS '+x);count++;};
(async()=>{
 assert.equal(createHash('sha256').update(await fs.readFile(path.join(moduleRoot,'vpn-account-authority-draft.cjs'))).digest('hex'),'00690bb5a00aafb6c7969ec6fb2b684f0ad3f84ff80254d42c9050b22ea8abf2');
 assert.equal(P.PRODUCTION_PROVIDER_FIRESTORE_ENABLED,false);assert.throws(P.createProductionProviderFirestorePort);assert.throws(W.createProductionProviderApprovalWriter);assert.throws(C.createProductionProviderV2);assert.throws(R.createProductionProviderReviewIssuer);assert.equal(R.PRODUCTION_PROVIDER_REVIEW_ENABLED,false);
 const app=initializeApp({projectId:project}),db=getFirestore(app);
 const root='vpnSyncAccounts/'+subject,ref=p=>db.doc(p),local=p=>ref(root+'/'+p);
 let signs=0,signHook=null,currentNow=now;
 try{
  assert.throws(()=>P.createProviderFirestorePortDraft({firestore:db,subjectUid:'not-synthetic',ownerUid:owner,profileId:scope.profileId,deviceKeyId}));
  const open=()=>P.createProviderFirestorePortDraft({firestore:db,subjectUid:subject,ownerUid:owner,profileId:scope.profileId,deviceKeyId});let port=open();
  await Promise.all([
   ref(root).create({uid:subject,enabled:true,keyId:scope.keyId,generation,authorityRevision:7,authorityGeneration:scope.authorityGeneration,recovery:'synthetic sentinel must not be read'}),
   ref('vpnSyncAuthorityControl/current').create({v:1,revision:2,generation:q.expectedControlGeneration,phase:'ready',updatedAt:now}),
   ref('vpnSyncAuthorityControl/ownerFence').create({v:1,uid:owner,authTime:token.auth_time,generation:q.ownerFenceGeneration,enabled:true,expiresAt:now+30000}),
   local('authority/current').create({v:1,uid:subject,revision:7,generation:scope.authorityGeneration,gateRevision:2,gateGeneration:q.expectedControlGeneration,gateOpen:true,vpnAllowed:true,capabilityRevision:3,capabilityGeneration:id('c2'),capabilityUpdatedAt:now}),
   local('authority/policy').create({v:1,subjectUid:subject,revision:3,generation:id('c2'),updatedAt:now,allowed:{voice:true,camera:true,screen:true,vpn:true}}),
   local('profiles/'+scope.profileId).create({uid:subject,profileId:scope.profileId,revision:4,keyId:scope.keyId,tombstone:false,ciphertext:'synthetic sentinel must not be read'}),
   local('providerV2/mirror').create({v:2,uid:subject,capabilityRevision:3,capabilityGeneration:id('c2'),capabilityUpdatedAt:now}),
   ref('vpnSyncAuthorityControl/providerReviewOwnerSession').create(ownerSessionRecord),
   local('providerV2Devices/'+deviceKeyId).create({v:2,uid:subject,authTime:identity.authTime,authEpoch:identity.authEpoch,session,deviceKeyId,generation,sequence:0,revoked:false,publicDer:native.publicKey.export({type:'spki',format:'der'}).toString('base64')})
  ]);
  let s=await port.readCommitted();assert.equal(s.account.recovery,undefined);assert.equal(s.profile.ciphertext,undefined);assert.equal(s.profileMetadata.profileRevision,4);assert.equal(s.subjectDeleted,false);pass('actual Admin projected account/profile fields, absent deletion marker and v2 device');
  const reviewer=(p=port,pin=C.deviceId(metadata.publicKey))=>R.createProviderReviewIssuerDraft({auth,store:p,readTrustedOwnerSession:async()=>ownerSession,pinnedOwnerUid:owner,pinnedOwnerEmail:email,metadataPublicKey:metadata.publicKey,metadataPinSha256:pin,clock:()=>currentNow});
  const requestReview=(x=q,p=port)=>{const {operation,providerId,...data}=x;void operation;void providerId;return reviewer(p).issue({bearer:'synthetic-token',data});};
  const proofRef=local('providerV2Proofs/'+scope.profileId);
  const writer=(rnd,p=port)=>W.createProviderApprovalWriterDraft({auth,store:p,readTrustedOwnerSession:async()=>ownerSession,pinnedOwnerUid:owner,pinnedOwnerEmail:email,clock:()=>currentNow,random:()=>rnd});
  const mutate=(x=q,rnd=id('01'),p=port)=>writer(rnd,p).mutate({bearer:'synthetic-token',data:x});
  const issue=(c,p=port)=>C.createProviderIssuerDraft({ports:{readTrustedIdentity:async()=>identity,cas:p.cas,readCommitted:p.readCommitted,signReceipt:async b=>{signs++;const signature=sign('sha256',b,{key:service.privateKey,dsaEncoding:'ieee-p1363'}).toString('base64url');if(signHook)await signHook();return signature;}},wall:()=>currentNow}).issue(c);
  assert.throws(()=>reviewer(port,null));await assert.rejects(requestReview());pass('missing pinned metadata key/proof denied');
  await local('providerV2/review').set(review());await assert.rejects(mutate());pass('legacy review without proof/session binding denied');
  await local('providerV2/reviewBinding').set({v:2,uid:subject,ownerUid:owner,ownerAuthTime:token.auth_time,ownerSession:ownerSession.session,ownerAuthEpoch:ownerSession.authEpoch,ownerFenceGeneration:q.ownerFenceGeneration,proofId:id('fe'),reviewHash:R.reviewHash(review()),expiresAt:review().expiresAt});
  await assert.rejects(mutate());await local('providerV2/reviewBinding').delete();await local('providerV2/review').delete();pass('forged binding without historical signed-proof consumption denied');
  for(const [label,packet] of [['wrong signer',proof(q,{},wrongMetadata)],['wrong owner UID',proof(q,{ownerUid:subject})],['wrong owner auth time',proof(q,{ownerAuthTime:token.auth_time-1})],['wrong owner fence',proof(q,{ownerFenceGeneration:id('aa')})],['wrong owner session',proof(q,{ownerSession:id('aa')})],['wrong auth epoch',proof(q,{ownerAuthEpoch:id('aa')})],['wrong profile revision',proof(q,{profileRevision:5})],['old grant fence',proof(q,{grantRevision:1,grantGeneration:id('aa')})],['unsupported combination',proof(q,{transport:'ws'})],['unknown URL field',proof(q,{url:'https://example.invalid'})],['expired proof',proof(q,{expiresAt:now})]]){
   await proofRef.set(packet);await assert.rejects(requestReview());assert.equal((await local('providerV2/review').get()).exists,false);pass(label+' proof denied');
  }
  for(const [protocol,transport,security,provider] of [['vless','tcp','tls','sing-box-1.14.11'],['vless','grpc','reality','sing-box-1.14.11'],['vless','xhttp','tls','xray-26.12.22'],['vless','xhttp','reality','xray-26.12.22'],['hysteria','hysteria','tls','sing-box-1.14.11'],['hysteria2','hysteria2','tls','sing-box-1.14.11'],['hysteria','hysteria','reality',null]])assert.equal(R.classifyTrustedMetadata({protocol,transport,security}),provider);
  pass('fixed catalog exact supported transport/security classification');
  await proofRef.set(proof());
  const {operation,providerId,...cleanRequest}=q;void operation;await assert.rejects(reviewer().issue({bearer:'synthetic-token',data:{...cleanRequest,providerId}}));assert.equal((await proofRef.get()).exists,true);pass('renderer-supplied provider claim rejected without consuming proof');
  await proofRef.set(proof(q,{expiresAt:now+5}));const reviews=await Promise.allSettled([requestReview(q,open()),requestReview(q,open())]);assert.equal(reviews.filter(x=>x.status==='fulfilled').length,1);assert.equal(reviews.find(x=>x.status==='fulfilled').value.providerId,'xray-26.12.22');assert.equal((await proofRef.get()).exists,false);pass('actual concurrent classifier proof CAS creates one Xray review');
  currentNow=now+6;await assert.rejects(mutate());await proofRef.set(proof(q,{proofId:id('f0'),issuedAt:currentNow}));await requestReview();pass('expired review denies approval and can be atomically replaced only by fresh unique proof');
  await ref('vpnSyncAuthorityControl/providerReviewOwnerSession').update({session:id('ff')});await assert.rejects(mutate());await ref('vpnSyncAuthorityControl/providerReviewOwnerSession').set(ownerSessionRecord);pass('owner session rotation blocks approval of previous review');
  const contenders=await Promise.allSettled([mutate(q,id('01'),open()),mutate(q,id('02'),open())]);assert.equal(contenders.filter(x=>x.status==='fulfilled').length,1);s=await port.readCommitted();let g=s.providerApproval;assert.equal(g.grantRevision,1);assert.equal((await local('providerV2/review').get()).exists,false);pass('actual Firestore concurrent grant CAS exactly one; review consumed');
  const bids=await Promise.allSettled([issue(command(),open()),issue(command(),open())]);assert.equal(bids.filter(x=>x.status==='fulfilled').length,1);assert.equal(signs,1);assert.equal((await port.readCommitted()).device.sequence,1);pass('actual Firestore concurrent sequence CAS exactly one signed receipt');
  port=open();await assert.rejects(issue(command()));assert.equal(signs,1);pass('recreated port denies persisted sequence replay');
  const revoke={...q,operation:'revoke',grantRevision:g.grantRevision,grantGeneration:g.grantGeneration};let dead=await mutate(revoke,id('03'));assert.equal(dead.enabled,false);await assert.rejects(issue(command(2)));pass('durable revoke rejects new issuance');
  const fresh={...q,grantRevision:dead.grantRevision,grantGeneration:dead.grantGeneration};await proofRef.set(proof(fresh));await assert.rejects(requestReview(fresh));pass('historical proof ID reuse denied even with fresh grant fence');await proofRef.set(proof(fresh,{proofId:id('f2')}));await requestReview(fresh);await assert.rejects(mutate(fresh,g.grantGeneration));assert.equal((await local('providerV2/review').get()).exists,true);assert.equal((await port.readCommitted()).providerApproval.grantRevision,2);pass('historical duplicate generation denied and review preserved');
  g=await mutate(fresh,id('04'));assert.equal(g.grantRevision,3);
  signHook=async()=>{await mutate({...q,operation:'revoke',grantRevision:g.grantRevision,grantGeneration:g.grantGeneration},id('05'));};
  await assert.rejects(issue(command(2)));assert.equal(signs,2);assert.equal((await port.readCommitted()).device.sequence,2);assert.equal((await port.readCommitted()).providerApproval.enabled,false);pass('actual revoke during signing denies receipt while reservation spent');
  signHook=null;dead=(await port.readCommitted()).providerApproval;
  const again={...q,grantRevision:dead.grantRevision,grantGeneration:dead.grantGeneration};await proofRef.set(proof(again,{proofId:id('f3')}));await requestReview(again);g=await mutate(again,id('06'));
  await local('providerV2/mirror').delete();await assert.rejects(issue(command(3)));assert.equal(signs,2);pass('missing trusted mirror denies');
  await local('providerV2/mirror').set({v:2,uid:subject,capabilityRevision:3,capabilityGeneration:id('c2'),capabilityUpdatedAt:now});
  await local('profiles/'+scope.profileId).update({revision:5,tombstone:true,ciphertext:null});await assert.rejects(issue(command(3)));assert.equal(signs,2);pass('actual profile tombstone/new revision rejects old grant');
  await ref('deletedAccounts/'+subject).create({uid:subject});s=await port.readCommitted();assert.equal(s.subjectDeleted,true);await assert.rejects(issue(command(3)));pass('projected deleted record existence denies');
  await local('profiles/'+scope.profileId).delete();await assert.rejects(issue(command(3)));g=await mutate({...q,operation:'revoke',grantRevision:g.grantRevision,grantGeneration:g.grantGeneration},id('08'));assert.equal(g.enabled,false);pass('missing profile denies issuance but does not block explicit revoke');
  await ref('deletedAccounts/'+owner).create({uid:owner});await assert.rejects(mutate({...q,operation:'revoke',grantRevision:g.grantRevision,grantGeneration:g.grantGeneration},id('07')));pass('deleted owner cannot mutate');
  console.log('VPN_PROVIDER_FIRESTORE_V2_DEMO_PASS '+count);
 } finally {await db.terminate();await deleteApp(app);}
})().catch(e=>{console.error(e);process.exitCode=1;});
