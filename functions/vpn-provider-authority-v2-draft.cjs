'use strict';
/** Review-only v2 provider authorization wire. No production imports, runtime grant or key. */
const {createHash,verify}=require('node:crypto');
const PRODUCTION_PROVIDER_V2_ENABLED=false;
const PROVIDERS=Object.freeze(['sing-box-1.14.11','xray-26.12.22']);
const AUD='timor-launcher-vpn-provider',DOMAIN='timor/vpn/provider-attestation/v2',CMD='timor/vpn/provider-command/v2',TTL=30_000,DEADLINE=5_000;
const fields=['v','aud','uid','authTime','authEpoch','session','nonce','deviceKeyId','generation','sequence','authorityRevision','authorityGeneration','grantRevision','grantGeneration','providerId','profileId','profileRevision','keyId','issuedAt','expiresAt','gateOpen','vpnAllowed'];
const selection=['authorityRevision','authorityGeneration','grantRevision','grantGeneration','providerId','profileId','profileRevision','keyId'];
const commandFields=['v','uid','authTime','authEpoch','session','nonce','deviceKeyId','generation','sequence','at','providerId','profileId','profileRevision','keyId','signature'];
const id=s=>typeof s==='string'&&/^[a-f0-9]{32}$/.test(s),hash=s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s),uid=s=>typeof s==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(s)&&!/^__.*__$/.test(s),pos=n=>Number.isSafeInteger(n)&&n>0;
const provider=s=>PROVIDERS.includes(s),sig=s=>typeof s==='string'&&/^[A-Za-z0-9_-]{86}$/.test(s)&&Buffer.from(s,'base64url').length===64&&Buffer.from(s,'base64url').toString('base64url')===s;
const fail=()=>{throw Error('VPN provider v2 unavailable');};
function exact(value,keys){if(!value||typeof value!=='object'||Array.isArray(value)||![Object.prototype,null].includes(Object.getPrototypeOf(value)))return null;const names=Reflect.ownKeys(value);if(names.length!==keys.length||keys.some(k=>!names.includes(k)))return null;const out={};for(const k of keys){const d=Object.getOwnPropertyDescriptor(value,k);if(!d||!d.enumerable||!Object.hasOwn(d,'value'))return null;out[k]=d.value;}return Object.freeze(out);}
const same=(a,b,keys)=>!!a&&!!b&&keys.every(k=>a[k]===b[k]);
function deviceId(publicKey){if(publicKey?.type!=='public'||publicKey.asymmetricKeyType!=='ec'||publicKey.asymmetricKeyDetails?.namedCurve!=='prime256v1')fail();return createHash('sha256').update(publicKey.export({type:'spki',format:'der'})).digest('hex');}
function validSelection(x){return x&&pos(x.authorityRevision)&&id(x.authorityGeneration)&&pos(x.grantRevision)&&id(x.grantGeneration)&&provider(x.providerId)&&id(x.profileId)&&pos(x.profileRevision)&&id(x.keyId);}
function validIdentity(x){return x&&uid(x.uid)&&/^synthetic-[A-Za-z0-9_-]{1,100}$/.test(x.uid)&&pos(x.authTime)&&id(x.authEpoch);}
function receiptBytes(body){return Buffer.from(JSON.stringify([DOMAIN,...fields.map(k=>body[k])]),'utf8');}
function commandBytes(c){return Buffer.from(JSON.stringify([CMD,...commandFields.filter(k=>k!=='signature').map(k=>c[k])]),'utf8');}
function validCommand(raw){const c=exact(raw,commandFields);return c&&c.v===2&&validIdentity(c)&&id(c.session)&&id(c.nonce)&&hash(c.deviceKeyId)&&id(c.generation)&&pos(c.sequence)&&pos(c.at)&&provider(c.providerId)&&id(c.profileId)&&pos(c.profileRevision)&&id(c.keyId)&&sig(c.signature)?c:null;}
function validBody(raw,now){const b=exact(raw,fields);return b&&b.v===2&&b.aud===AUD&&validIdentity(b)&&id(b.session)&&id(b.nonce)&&hash(b.deviceKeyId)&&id(b.generation)&&pos(b.sequence)&&validSelection(b)&&pos(b.issuedAt)&&pos(b.expiresAt)&&b.authTime<=Math.floor(b.issuedAt/1000)&&b.issuedAt<=now&&b.expiresAt>now&&b.expiresAt>b.issuedAt&&b.expiresAt-b.issuedAt<=TTL&&b.gateOpen===true&&b.vpnAllowed===true?b:null;}
function createProductionProviderV2(){fail();}
/** Dormant authority composition. Actual acceptedVpnAuthority is imported below.
 * The proposed QA-only writer requires an independent trusted profile review. Current encrypted profile alone cannot identify provider.
 * Production constructor remains closed; only bound test adapter has been exercised. */
function createProviderIssuerDraft({ports,wall}){
 const {acceptedVpnAuthority,VPN_AUTHORITY_WRITER_ENABLED}=require('./vpn-account-authority-draft.cjs');if(VPN_AUTHORITY_WRITER_ENABLED!==false)fail();
 if(typeof acceptedVpnAuthority!=='function'||!ports||typeof wall!=='function')fail();
 function approved(snapshot,c,identity,nextSequence,now){
  if(!snapshot||snapshot.subjectDeleted!==false||!validIdentity(identity)||!same(identity,c,['uid','authTime','authEpoch'])||!pos(identity.expiresAt)||identity.expiresAt<=now)return null;
  const a=acceptedVpnAuthority({subject:identity.uid,account:snapshot.account,rawControl:snapshot.control,rawAuthority:snapshot.authority,rawPolicy:snapshot.policy,mirror:snapshot.mirror});if(!a)return null;
  const p=exact(snapshot.profile,['profileId','profileRevision','keyId','tombstone']);if(!p||p.tombstone!==false||!same(p,c,['profileId','profileRevision','keyId'])||snapshot.account.keyId!==p.keyId)return null;
  const g=exact(snapshot.providerApproval,['v','uid',...selection,'enabled']);if(!g||g.v!==2||g.enabled!==true||g.uid!==identity.uid||!validSelection(g)||g.authorityRevision!==a.revision||g.authorityGeneration!==a.generation||!same(g,p,['profileId','profileRevision','keyId'])||g.providerId!==c.providerId)return null;
  const d=exact(snapshot.device,['v','uid','authTime','authEpoch','session','deviceKeyId','generation','sequence','revoked','publicKey']);if(!d||d.v!==2||d.revoked!==false||!same(d,c,['uid','authTime','authEpoch','session','deviceKeyId','generation'])||snapshot.account.generation!==d.generation||d.sequence!==nextSequence||deviceId(d.publicKey)!==c.deviceKeyId)return null;
  if(!verify('sha256',commandBytes(c),{key:d.publicKey,dsaEncoding:'ieee-p1363'},Buffer.from(c.signature,'base64url')))return null;
  return g;
 }
 async function issue(raw){
  try{
   const c=validCommand(raw);if(!c)fail();const start=wall();if(!pos(start)||c.at>start||start-c.at>DEADLINE)fail();const identity=await ports.readTrustedIdentity();
   // CAS callback must read all authoritative records and reserve exact device sequence atomically.
   const body=await ports.cas(c, snapshot=>{
    const now=wall();if(now<start||now-start>DEADLINE)fail();const g=approved(snapshot,c,identity,c.sequence-1,now);if(!g)fail();
    const expiresAt=Math.min(now+TTL,identity.expiresAt),b=Object.freeze({v:2,aud:AUD,uid:c.uid,authTime:c.authTime,authEpoch:c.authEpoch,session:c.session,nonce:c.nonce,deviceKeyId:c.deviceKeyId,generation:c.generation,sequence:c.sequence,...Object.fromEntries(selection.map(k=>[k,g[k]])),issuedAt:now,expiresAt,gateOpen:true,vpnAllowed:true});if(!validBody(b,now))fail();return b;
   });
   const recheck=async()=>{const now=wall();if(now<start||now-start>DEADLINE||!validBody(body,now))fail();const i=await ports.readTrustedIdentity(),snapshot=await ports.readCommitted();const g=approved(snapshot,c,i,c.sequence,wall());if(!g||!same(identity,i,['uid','authTime','authEpoch','expiresAt'])||!same(g,body,selection)||!validBody(body,wall()))fail();};
   await recheck();const signature=await ports.signReceipt(receiptBytes(body));if(!sig(signature))fail();await recheck();return Object.freeze({body,signature});
  }catch{fail();}
 }
 return Object.freeze({issue});
}
module.exports={PRODUCTION_PROVIDER_V2_ENABLED,PROVIDERS,fields,selection,commandFields,receiptBytes,commandBytes,createProductionProviderV2,createProviderIssuerDraft,deviceId};
