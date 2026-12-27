'use strict';
// Synthetic single-lease supervisor contract only. No production service/registration.
const {verify,randomBytes}=require('node:crypto');
const {deviceId,receiptBytes,fields,PROVIDERS,PRODUCTION_PROVIDER_V2_ENABLED}=require('./vpn-provider-authority-v2-draft.cjs');
const {acceptedVpnAuthority,VPN_AUTHORITY_WRITER_ENABLED}=require('./vpn-account-authority-draft.cjs');
const PRODUCTION_SESSION_WORKER_ENABLED=false;
const fail=()=>{throw Error('VPN session worker unavailable');};
const id=x=>typeof x==='string'&&/^[a-f0-9]{32}$/.test(x);
const hash=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const positive=x=>Number.isSafeInteger(x)&&x>0;
const exact=(x,keys)=>x&&typeof x==='object'&&[Object.prototype,null].includes(Object.getPrototypeOf(x))&&Reflect.ownKeys(x).length===keys.length&&keys.every(k=>{const d=Object.getOwnPropertyDescriptor(x,k);return d&&d.enumerable&&Object.hasOwn(d,'value');});
const caps=Object.freeze({memoryBytes:192*1024*1024,cpuPercent:50,tasks:64,runtimeMaxMs:30000,privateNetwork:true,publicListener:false,noNewPrivileges:true,nonRoot:true});
const fenceKeys=fields.filter(k=>!['v','aud','gateOpen','vpnAllowed','issuedAt'].includes(k));
function createProductionSessionWorkerSupervisor(){fail();}
function createSessionWorkerSupervisorDraft({authority,workers,pin,pinSha256,wall=()=>Date.now(),mono=()=>performance.now(),pollMs=100,boundMs=500}){
 if(PRODUCTION_PROVIDER_V2_ENABLED!==false||VPN_AUTHORITY_WRITER_ENABLED!==false||!hash(pinSha256)||deviceId(pin)!==pinSha256||!authority||!workers||!Number.isInteger(pollMs)||pollMs<25||pollMs>250||!Number.isInteger(boundMs)||boundMs<50||boundMs>1000)fail();
 let state='idle',epoch=0,worker=null,lease=null,timer=null,expiryTimer=null,rechecking=false,stopPromise=null,startPromise=null;
 let lastWall=0,lastMono=0,deadline=0;
 const bounded=(fn,ms=boundMs)=>new Promise((resolve,reject)=>{const t=setTimeout(()=>reject(Error('bounded operation timeout')),ms);Promise.resolve().then(fn).then(x=>{clearTimeout(t);resolve(x);},e=>{clearTimeout(t);reject(e);});});
 function valid(packet){
  if(!exact(packet,['body','signature'])||!exact(packet.body,fields)||typeof packet.signature!=='string')fail();
  const b=packet.body,w=wall(),m=mono(),raw=Buffer.from(packet.signature,'base64url');
  if(b.v!==2||b.aud!=='timor-launcher-vpn-provider'||typeof b.uid!=='string'||!/^synthetic-[A-Za-z0-9_-]{1,100}$/.test(b.uid)||!PROVIDERS.includes(b.providerId)||b.gateOpen!==true||b.vpnAllowed!==true||!positive(b.authTime)||b.authTime>Math.floor(b.issuedAt/1000)||!positive(b.sequence)||!positive(b.authorityRevision)||!positive(b.grantRevision)||!positive(b.profileRevision)||!hash(b.deviceKeyId)||!['authEpoch','session','nonce','generation','authorityGeneration','grantGeneration','profileId','keyId'].every(k=>id(b[k]))||!positive(b.issuedAt)||!positive(b.expiresAt)||!positive(w)||!Number.isFinite(m)||m<0||b.issuedAt>w||b.expiresAt<=w||b.expiresAt-b.issuedAt>30000||raw.length!==64||raw.toString('base64url')!==packet.signature||!verify('sha256',receiptBytes(b),{key:pin,dsaEncoding:'ieee-p1363'},raw))fail();
  lastWall=w;lastMono=m;deadline=m+b.expiresAt-w;
  return Object.freeze(Object.fromEntries(fenceKeys.map(k=>[k,b[k]])));
 }
 function timeCurrent(){const w=wall(),m=mono();if(!positive(w)||!Number.isFinite(m)||w<lastWall||m<lastMono||w>=lease.expiresAt||m>=deadline)return false;lastWall=w;lastMono=m;return true;}
 async function checkCurrent(){
  if(!lease||!timeCurrent())return false;
  const s=await bounded(()=>authority.readCommitted());
  if(!s||s.subjectDeleted!==false||s.account?.generation!==lease.generation||s.account.keyId!==lease.keyId)return false;
  const a=acceptedVpnAuthority({subject:lease.uid,account:s.account,rawControl:s.control,rawAuthority:s.authority,rawPolicy:s.policy,mirror:s.mirror});
  const g=s.providerApproval,p=s.profile,d=s.device;
  const selection=['authorityRevision','authorityGeneration','grantRevision','grantGeneration','providerId','profileId','profileRevision','keyId'];
  return !!(a&&a.revision===lease.authorityRevision&&a.generation===lease.authorityGeneration&&g?.v===2&&g.uid===lease.uid&&g.enabled===true&&selection.every(k=>g[k]===lease[k])&&p?.tombstone===false&&['profileId','profileRevision','keyId'].every(k=>p[k]===lease[k])&&d?.v===2&&d.revoked===false&&['uid','authTime','authEpoch','session','deviceKeyId','generation','sequence'].every(k=>d[k]===lease[k])&&deviceId(d.publicKey)===lease.deviceKeyId&&timeCurrent());
 }
 function clearTimers(){if(timer!==null)clearInterval(timer);if(expiryTimer!==null)clearTimeout(expiryTimer);timer=expiryTimer=null;}
 async function stopExact(w){
  if(!w)return true;
  try{const p=await bounded(()=>workers.stopOwned(w),4000);return exact(p,['birth','exited'])&&p.birth===w.birth&&p.exited===true;}catch{return false;}
 }
 function revoke(){
  // Invalidate synchronous before any awaited process operation.
  if(state==='terminal'||state==='fault')return Promise.resolve(state==='terminal');
  if(stopPromise)return stopPromise;
  epoch++;clearTimers();state='stopping';
  stopPromise=(async()=>{
   if(startPromise){try{await startPromise;}catch{/* start failure remains closed */}}
   const owned=worker;worker=null;
   const ok=await stopExact(owned);
   lease=null;state=ok&&state!=='fault'?'terminal':'fault';return state==='terminal';
  })();return stopPromise;
 }
 function arm(){
  timer=setInterval(()=>{if(state!=='running'||rechecking)return;rechecking=true;void checkCurrent().then(ok=>{if(!ok)void revoke();},()=>{void revoke();}).finally(()=>{rechecking=false;});},pollMs);
  expiryTimer=setTimeout(()=>{void revoke();},Math.max(0,Math.ceil(deadline-mono())));
 }
 function start(handle){
  if(state!=='idle')return Promise.resolve(false);
  state='starting';const ownEpoch=++epoch;
  startPromise=(async()=>{
   try{
    // Opaque handle belongs to trusted authority; reserve must atomically consume
    // exact receipt/sequence once before issuing it. No renderer request fields.
    const packet=await bounded(()=>authority.reserve(handle));if(epoch!==ownEpoch)return false;
    lease=valid(packet);if(!await checkCurrent()||epoch!==ownEpoch)return false;
    const birth=randomBytes(16).toString('hex');
    // No command, endpoint, credential or config is accepted from caller.
    // Adapter must enforce caps and independently attest exact owned birth.
    const pending=Promise.resolve().then(()=>workers.startOwned({birth,lease,caps}));
    let w;try{w=await bounded(()=>pending,2000);}catch{
     // If late spawn completes, observe/stop exact returned worker. Cannot mark
     // safe until ownership is known; keep permanent fault latch meanwhile.
     state='fault';void pending.then(late=>{if(late?.birth===birth)return stopExact(late);return false;},()=>{});return false;
    }
    if(!w||w.birth!==birth||w.enforcedCaps!==caps||typeof w.exited?.then!=='function'){
     if(w?.birth===birth)await stopExact(w);state='fault';return false;
    }
    worker=w;
    void w.exited.then(()=>{if(worker===w&&state==='running')void revoke();},()=>{if(worker===w)void revoke();});
    if(epoch!==ownEpoch||!await checkCurrent()||epoch!==ownEpoch)return false;
    state='running';arm();return true;
   }catch{return false;}
   finally{
    if(state==='starting'){const held=worker;worker=null;const ok=await stopExact(held);lease=null;state=ok?'terminal':'fault';}
   }
  })();
  return startPromise;
 }
 return Object.freeze({start,revoke,status:()=>state});
}
module.exports={PRODUCTION_SESSION_WORKER_ENABLED,createProductionSessionWorkerSupervisor,createSessionWorkerSupervisorDraft};
