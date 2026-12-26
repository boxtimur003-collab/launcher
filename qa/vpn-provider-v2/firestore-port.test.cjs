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
const W=require(path.join(moduleRoot,'vpn-provider-approval-v2-draft.cjs')),C=require(path.join(moduleRoot,'vpn-provider-authority-v2-draft.cjs')),P=require(path.join(moduleRoot,'vpn-provider-firestore-v2-draft.cjs'));
const now=1800000000000,owner='synthetic-owner',subject='synthetic-subject',email='owner@example.invalid',id=x=>x.repeat(16);
const scope={authorityRevision:7,authorityGeneration:id('b1'),providerId:'xray-26.12.22',profileId:id('b3'),profileRevision:4,keyId:id('b4')};
const q={operation:'approve',subjectUid:subject,ownerFenceGeneration:id('a1'),expectedControlRevision:2,expectedControlGeneration:id('c1'),grantRevision:0,grantGeneration:null,...scope};
const token={uid:owner,email,email_verified:true,firebase:{sign_in_provider:'google.com'},auth_time:now/1000,exp:now/1000+60};
const authUser=(uid)=>({uid,email:uid===owner?email:'subject@example.invalid',emailVerified:true,disabled:false,providerData:[{providerId:'google.com'}]});
const auth={verifyIdToken:async(b,revoked)=>{if(b!=='synthetic-token'||revoked!==true)throw Error('auth');return token;},getUser:async who=>authUser(who)};
const identity={uid:subject,authTime:now/1000,authEpoch:id('aa'),expiresAt:now+60000},generation=id('ab'),session=id('11'),nonce=id('22');
const review=(x=q)=>({v:2,uid:subject,ownerUid:owner,ownerAuthTime:token.auth_time,ownerFenceGeneration:q.ownerFenceGeneration,controlRevision:2,controlGeneration:q.expectedControlGeneration,authorityRevision:x.authorityRevision,authorityGeneration:x.authorityGeneration,grantRevision:x.grantRevision,grantGeneration:x.grantGeneration,providerId:x.providerId,profileId:x.profileId,profileRevision:x.profileRevision,keyId:x.keyId,expiresAt:now+20000,approved:true});
const native=generateKeyPairSync('ec',{namedCurve:'prime256v1'}),service=generateKeyPairSync('ec',{namedCurve:'prime256v1'}),deviceKeyId=C.deviceId(native.publicKey);
const command=(seq=1)=>{const c={v:2,uid:subject,authTime:identity.authTime,authEpoch:identity.authEpoch,session,nonce,deviceKeyId,generation,sequence:seq,at:now,providerId:scope.providerId,profileId:scope.profileId,profileRevision:scope.profileRevision,keyId:scope.keyId};return {...c,signature:sign('sha256',C.commandBytes(c),{key:native.privateKey,dsaEncoding:'ieee-p1363'}).toString('base64url')};};
let count=0;const pass=x=>{console.log('PASS '+x);count++;};
(async()=>{
 assert.equal(createHash('sha256').update(await fs.readFile(path.join(moduleRoot,'vpn-account-authority-draft.cjs'))).digest('hex'),'00690bb5a00aafb6c7969ec6fb2b684f0ad3f84ff80254d42c9050b22ea8abf2');
 assert.equal(P.PRODUCTION_PROVIDER_FIRESTORE_ENABLED,false);assert.throws(P.createProductionProviderFirestorePort);assert.throws(W.createProductionProviderApprovalWriter);assert.throws(C.createProductionProviderV2);
 const app=initializeApp({projectId:project}),db=getFirestore(app);
 const root='vpnSyncAccounts/'+subject,ref=p=>db.doc(p),local=p=>ref(root+'/'+p);
 let signs=0,signHook=null;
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
   local('providerV2/review').create(review()),
   local('providerV2Devices/'+deviceKeyId).create({v:2,uid:subject,authTime:identity.authTime,authEpoch:identity.authEpoch,session,deviceKeyId,generation,sequence:0,revoked:false,publicDer:native.publicKey.export({type:'spki',format:'der'}).toString('base64')})
  ]);
  let s=await port.readCommitted();assert.equal(s.account.recovery,undefined);assert.equal(s.profile.ciphertext,undefined);assert.equal(s.profileMetadata.profileRevision,4);assert.equal(s.subjectDeleted,false);pass('actual Admin projected account/profile fields, absent deletion marker and v2 device');
  const writer=(rnd,p=port)=>W.createProviderApprovalWriterDraft({auth,store:p,pinnedOwnerUid:owner,pinnedOwnerEmail:email,clock:()=>now,random:()=>rnd});
  const mutate=(x=q,rnd=id('01'),p=port)=>writer(rnd,p).mutate({bearer:'synthetic-token',data:x});
  const issue=(c,p=port)=>C.createProviderIssuerDraft({ports:{readTrustedIdentity:async()=>identity,cas:p.cas,readCommitted:p.readCommitted,signReceipt:async b=>{signs++;const signature=sign('sha256',b,{key:service.privateKey,dsaEncoding:'ieee-p1363'}).toString('base64url');if(signHook)await signHook();return signature;}},wall:()=>now}).issue(c);
  const contenders=await Promise.allSettled([mutate(q,id('01'),open()),mutate(q,id('02'),open())]);assert.equal(contenders.filter(x=>x.status==='fulfilled').length,1);s=await port.readCommitted();let g=s.providerApproval;assert.equal(g.grantRevision,1);assert.equal((await local('providerV2/review').get()).exists,false);pass('actual Firestore concurrent grant CAS exactly one; review consumed');
  const bids=await Promise.allSettled([issue(command(),open()),issue(command(),open())]);assert.equal(bids.filter(x=>x.status==='fulfilled').length,1);assert.equal(signs,1);assert.equal((await port.readCommitted()).device.sequence,1);pass('actual Firestore concurrent sequence CAS exactly one signed receipt');
  port=open();await assert.rejects(issue(command()));assert.equal(signs,1);pass('recreated port denies persisted sequence replay');
  const revoke={...q,operation:'revoke',grantRevision:g.grantRevision,grantGeneration:g.grantGeneration};let dead=await mutate(revoke,id('03'));assert.equal(dead.enabled,false);await assert.rejects(issue(command(2)));pass('durable revoke rejects new issuance');
  const fresh={...q,grantRevision:dead.grantRevision,grantGeneration:dead.grantGeneration};await local('providerV2/review').set(review(fresh));await assert.rejects(mutate(fresh,g.grantGeneration));assert.equal((await local('providerV2/review').get()).exists,true);assert.equal((await port.readCommitted()).providerApproval.grantRevision,2);pass('historical duplicate generation denied and review preserved');
  g=await mutate(fresh,id('04'));assert.equal(g.grantRevision,3);
  signHook=async()=>{await mutate({...q,operation:'revoke',grantRevision:g.grantRevision,grantGeneration:g.grantGeneration},id('05'));};
  await assert.rejects(issue(command(2)));assert.equal(signs,2);assert.equal((await port.readCommitted()).device.sequence,2);assert.equal((await port.readCommitted()).providerApproval.enabled,false);pass('actual revoke during signing denies receipt while reservation spent');
  signHook=null;dead=(await port.readCommitted()).providerApproval;
  const again={...q,grantRevision:dead.grantRevision,grantGeneration:dead.grantGeneration};await local('providerV2/review').set(review(again));g=await mutate(again,id('06'));
  await local('providerV2/mirror').delete();await assert.rejects(issue(command(3)));assert.equal(signs,2);pass('missing trusted mirror denies');
  await local('providerV2/mirror').set({v:2,uid:subject,capabilityRevision:3,capabilityGeneration:id('c2'),capabilityUpdatedAt:now});
  await local('profiles/'+scope.profileId).update({revision:5,tombstone:true,ciphertext:null});await assert.rejects(issue(command(3)));assert.equal(signs,2);pass('actual profile tombstone/new revision rejects old grant');
  await ref('deletedAccounts/'+subject).create({uid:subject});s=await port.readCommitted();assert.equal(s.subjectDeleted,true);await assert.rejects(issue(command(3)));pass('projected deleted record existence denies');
  await local('profiles/'+scope.profileId).delete();await assert.rejects(issue(command(3)));g=await mutate({...q,operation:'revoke',grantRevision:g.grantRevision,grantGeneration:g.grantGeneration},id('08'));assert.equal(g.enabled,false);pass('missing profile denies issuance but does not block explicit revoke');
  await ref('deletedAccounts/'+owner).create({uid:owner});await assert.rejects(mutate({...q,operation:'revoke',grantRevision:g.grantRevision,grantGeneration:g.grantGeneration},id('07')));pass('deleted owner cannot mutate');
  console.log('VPN_PROVIDER_FIRESTORE_V2_DEMO_PASS '+count);
 } finally {await db.terminate();await deleteApp(app);}
})().catch(e=>{console.error(e);process.exitCode=1;});
