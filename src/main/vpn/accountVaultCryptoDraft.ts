import {createCipheriv,createDecipheriv,randomBytes,scrypt} from 'node:crypto';
import {performance} from 'node:perf_hooks';
import {exactObject,validProfileMeta,type VpnProfileMeta} from '../../shared/vpnPlan';
import {classifyVpnProfileBackendDraft} from './profileBackendDraft';
import {inspectVpnLink} from '../../shared/vpnPreview';

// Dormant source proposal. Never import into production IPC, Gate, Firebase, or a provider.
// Only a future trusted main-process auth adapter may create an account lease.
export const ACCOUNT_VPN_SYNC_ENABLED = false as const;
const BAD=()=>new Error('Защищённые данные VPN недоступны.');
const PROFILE_LIMIT=32768, GCM_NONCE=12, GCM_TAG=16, KEY_BYTES=32, SALT_BYTES=16;
const idOk=(x:unknown):x is string=>typeof x==='string'&&/^[a-f0-9]{32}$/.test(x);
const uidOk=(x:unknown):x is string=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(x)&&!/^__.*__$/.test(x);
const validKey=(x:unknown):x is Buffer=>Buffer.isBuffer(x)&&x.length===KEY_BYTES;
const revisionOk=(x:unknown):x is number=>typeof x==='number'&&Number.isSafeInteger(x)&&x>=1;
export type ProfileBinding=Readonly<{uid:string;keyId:string;profileId:string;revision:number}>;
type AccountKeyBinding=Readonly<{uid:string;keyId:string}>;
type Envelope={v:1;nonce:string;tag:string;body:string};
export type ProfileEnvelope=Envelope;
export type RecoveryEnvelope=Envelope&{kdf:'scrypt-v1';salt:string};
type StoredProfile=VpnProfileMeta&{link:string};

function profileAad(binding:ProfileBinding):Buffer{
  if(!exactObject(binding,['uid','keyId','profileId','revision'])||!uidOk(binding.uid)||
    !idOk(binding.keyId)||!idOk(binding.profileId)||!revisionOk(binding.revision))throw BAD();
  return Buffer.from(JSON.stringify(['timor:vpn:profile',1,binding.uid,binding.keyId,binding.profileId,binding.revision]),'utf8');
}
function recoveryAad(binding:AccountKeyBinding):Buffer{
  if(!exactObject(binding,['uid','keyId'])||!uidOk(binding.uid)||!idOk(binding.keyId))throw BAD();
  return Buffer.from(JSON.stringify(['timor:vpn:recovery',1,binding.uid,binding.keyId,'scrypt-v1']),'utf8');
}
function b64(value:unknown,min:number,max:number):Buffer{
  if(typeof value!=='string'||value.length>Math.ceil(max*4/3)||!/^[A-Za-z0-9_-]+$/.test(value))throw BAD();
  const data=Buffer.from(value,'base64url');
  if(data.length<min||data.length>max||data.toString('base64url')!==value)throw BAD();
  return data;
}
function validatedProfile(raw:unknown,id:string):StoredProfile{
  if(!exactObject(raw,['id','protocol','link'])||raw.id!==id||typeof raw.link!=='string'||
    !validProfileMeta({id:raw.id,protocol:raw.protocol}))throw BAD();
  const checked=inspectVpnLink(raw.link);
  if(!checked.ok||checked.protocol!==raw.protocol)throw BAD();
  const backend=classifyVpnProfileBackendDraft(raw.link);if(!backend.ok||backend.protocol!==checked.protocol)throw BAD();
  return {id,protocol:checked.protocol,link:raw.link};
}
function seal(key:Buffer,aad:Buffer,plain:Buffer,limit:number):Envelope{
  if(!validKey(key)||plain.length<1||plain.length>limit)throw BAD();
  const nonce=randomBytes(GCM_NONCE);
  const c=createCipheriv('aes-256-gcm',key,nonce,{authTagLength:GCM_TAG});
  c.setAAD(aad);
  const body=Buffer.concat([c.update(plain),c.final()]);
  return {v:1,nonce:nonce.toString('base64url'),tag:c.getAuthTag().toString('base64url'),body:body.toString('base64url')};
}
function unseal(key:Buffer,aad:Buffer,record:unknown,limit:number):Buffer{
  if(!validKey(key)||!exactObject(record,['v','nonce','tag','body'])||record.v!==1)throw BAD();
  const nonce=b64(record.nonce,GCM_NONCE,GCM_NONCE),tag=b64(record.tag,GCM_TAG,GCM_TAG),body=b64(record.body,1,limit);
  const d=createDecipheriv('aes-256-gcm',key,nonce,{authTagLength:GCM_TAG});
  d.setAAD(aad);d.setAuthTag(tag);
  let first:Buffer|undefined,last:Buffer|undefined;
  try{first=d.update(body);last=d.final();return Buffer.concat([first,last]);}
  finally{first?.fill(0);last?.fill(0);}
}
export function generateAccountVpnKey():Buffer{return randomBytes(KEY_BYTES);}
/** User-held recovery code; never persist or upload it. Caller wipes the returned buffer. */
export function generateVpnRecoveryCode():Buffer{
  const random=randomBytes(24);
  try{return Buffer.from(random.toString('base64url'),'ascii');}finally{random.fill(0);}
}
/** Return ciphertext only. The caller must be trusted main and hold a current lease. */
export function sealAccountProfile(key:Buffer,binding:ProfileBinding,raw:unknown):ProfileEnvelope{
  let plain:Buffer|undefined;
  try{
    const aad=profileAad(binding);
    plain=Buffer.from(JSON.stringify(validatedProfile(raw,binding.profileId)),'utf8');
    return seal(key,aad,plain,PROFILE_LIMIT);
  }catch{throw BAD();}finally{plain?.fill(0);}
}
/** Main-only use; never serialize the result to renderer, logs, Firestore, or diagnostics. */
export function openAccountProfile(key:Buffer,binding:ProfileBinding,record:unknown):StoredProfile{
  let plain:Buffer|undefined;
  try{
    plain=unseal(key,profileAad(binding),record,PROFILE_LIMIT);
    const text=new TextDecoder('utf-8',{fatal:true}).decode(plain);
    const p=validatedProfile(JSON.parse(text),binding.profileId);
    if(JSON.stringify(p)!==text)throw BAD(); // unknown, duplicate or noncanonical fields fail closed
    return p;
  }catch{throw BAD();}finally{plain?.fill(0);}
}
// Fixed scrypt parameters prevent untrusted KDF-cost injection. User should choose a generated
// high-entropy recovery code; length checking cannot guarantee entropy. No password reuse.
const RECOVERY_DEADLINE_MS=30000, RECOVERY_WINDOW_MS=60000, RECOVERY_MAX_STARTS=6;
let recoveryBusy=false;
const recoveryStarts:number[]=[];
function canonicalCode(code:Buffer):boolean{
  if(!Buffer.isBuffer(code)||code.length!==32)return false;
  const text=code.toString('utf8');
  if(!/^[A-Za-z0-9_-]{32}$/.test(text)||!Buffer.from(text,'ascii').equals(code))return false;
  let decoded:Buffer|undefined;
  try{decoded=b64(text,24,24);return true;}catch{return false;}finally{decoded?.fill(0);}
}
function derive(code:Buffer,salt:Buffer):Promise<Buffer>{
  if(!canonicalCode(code)||salt.length!==SALT_BYTES)return Promise.reject(BAD());
  const now=performance.now();
  while(recoveryStarts.length&&now-recoveryStarts[0]>=RECOVERY_WINDOW_MS)recoveryStarts.shift();
  if(recoveryBusy||recoveryStarts.length>=RECOVERY_MAX_STARTS)return Promise.reject(BAD());
  const copy=Buffer.from(code);recoveryBusy=true;recoveryStarts.push(now);
  return new Promise((resolve,reject)=>{
    let expired=false;
    const timeout=setTimeout(()=>{expired=true;reject(BAD());},RECOVERY_DEADLINE_MS);
    timeout.unref();
    try{scrypt(copy,salt,KEY_BYTES,{N:131072,r:8,p:1,maxmem:192*1024*1024},(err,key)=>{
      clearTimeout(timeout);copy.fill(0);recoveryBusy=false;
      // The timeout does not cancel native scrypt. Keep the single slot until it returns, then discard any late result.
      if(expired||performance.now()-now>=RECOVERY_DEADLINE_MS||err){key?.fill(0);reject(BAD());}
      else resolve(key);
    });}catch{clearTimeout(timeout);copy.fill(0);recoveryBusy=false;reject(BAD());}
  });
}
/** Explicit recovery setup only. Generate the 192-bit code here; never accept caller-chosen setup codes.
 * Caller owns and wipes code, and must present it only via trusted local consent UI. */
export async function makeRecoveryEnvelope(key:Buffer,binding:AccountKeyBinding):Promise<{code:Buffer;envelope:RecoveryEnvelope}>{
  let derived:Buffer|undefined,copy:Buffer|undefined,code:Buffer|undefined,success=false;
  try{
    if(!validKey(key))throw BAD();
    const aad=recoveryAad(binding),salt=randomBytes(SALT_BYTES);
    code=generateVpnRecoveryCode();copy=Buffer.from(key);derived=await derive(code,salt);
    const envelope={...seal(derived,aad,copy,KEY_BYTES),kdf:'scrypt-v1' as const,salt:salt.toString('base64url')};
    success=true;return {code,envelope};
  }catch{throw BAD();}finally{derived?.fill(0);copy?.fill(0);if(!success)code?.fill(0);}
}
/** Explicit unlock of an already authenticated account. Caller owns and wipes returned key. */
export async function recoverAccountKey(binding:AccountKeyBinding,record:unknown,code:Buffer):Promise<Buffer>{
  let derived:Buffer|undefined,plain:Buffer|undefined;
  try{
    const aad=recoveryAad(binding);
    const keys=['v','kdf','salt','nonce','tag','body'] as const;
    if(!exactObject(record,keys))throw BAD();
    // Reject accessors and snapshot all fields before awaiting expensive KDF.
    const descriptors=Object.getOwnPropertyDescriptors(record);
    if(keys.some(k=>!descriptors[k]||!Object.hasOwn(descriptors[k],'value')))throw BAD();
    const values=Object.fromEntries(keys.map(k=>[k,descriptors[k].value]));
    if(values.v!==1||values.kdf!=='scrypt-v1')throw BAD();
    const salt=b64(values.salt,SALT_BYTES,SALT_BYTES);
    const snapshot=Object.freeze({v:1,nonce:b64(values.nonce,GCM_NONCE,GCM_NONCE).toString('base64url'),
      tag:b64(values.tag,GCM_TAG,GCM_TAG).toString('base64url'),body:b64(values.body,KEY_BYTES,KEY_BYTES).toString('base64url')});
    derived=await derive(code,salt);
    plain=unseal(derived,aad,snapshot,KEY_BYTES);
    if(!validKey(plain))throw BAD();
    return Buffer.from(plain);
  }catch{throw BAD();}finally{derived?.fill(0);plain?.fill(0);}
}

/** Contract for a future MAIN-OWNED authority. No implementation or renderer input exists here.
 * Verify issuer/audience/expiry/revocation plus open Gate and individual VPN entitlement.
 * session is an opaque main session id, refreshed only on authenticated account transition. */
type Principal=Readonly<{uid:string;session:string;expiresAt:number;gateOpen:boolean;vpnAllowed:boolean}>;
type Lease=Readonly<{uid:string;session:string;expiresAt:number;epoch:number}>;
const validPrincipal=(p:unknown):p is Principal=>{
  if(!exactObject(p,['uid','session','expiresAt','gateOpen','vpnAllowed']))return false;
  const now=Date.now();
  return uidOk(p.uid)&&idOk(p.session)&&typeof p.expiresAt==='number'&&Number.isSafeInteger(p.expiresAt)&&
    p.expiresAt>now&&p.expiresAt<=now+3600000&&p.gateOpen===true&&p.vpnAllowed===true;
};
/** Synthetic lease contract only. Composition root MUST revoke on logout, deletion, token failure,
 * entitlement/Gate change, window loss, shutdown. Recheck after await and before dispatch/publish.
 * stopAndForget returns true only for confirmed stop/wipe; otherwise locks until restart.
 * A future asynchronous host must keep its own lock until verified termination. No IPC accepts lease or principal. */
export class AccountVaultEpochDraft{
  private epoch=0;
  private shutdownFailed=false;
  private deadline=0;
  private expiryTimer:ReturnType<typeof setTimeout>|null=null;
  private active:{uid:string;session:string}|null=null;
  private leases=new WeakSet<Lease>();
  constructor(private readonly verifyMain:()=>Promise<Principal|null>,private readonly stopAndForget:()=>boolean){}
  private armExpiry(expiresAt:number):void{
    if(this.expiryTimer&&this.deadline<=expiresAt)return;
    if(this.expiryTimer)clearTimeout(this.expiryTimer);
    this.deadline=expiresAt;
    const generation=this.epoch;
    this.expiryTimer=setTimeout(()=>{if(generation===this.epoch)this.revoke();},Math.max(0,expiresAt-Date.now()));
    this.expiryTimer.unref();
  }
  revoke():void{
    if(this.expiryTimer)clearTimeout(this.expiryTimer);
    this.expiryTimer=null;this.deadline=0;
    this.epoch++;this.active=null;this.leases=new WeakSet<Lease>();
    try{if(this.stopAndForget()!==true)this.shutdownFailed=true;}catch{this.shutdownFailed=true;}
    // Never reopen a generation after unconfirmed cleanup. A real host must also hold its own stop gate.
  }
  async begin():Promise<Lease>{
    if(this.shutdownFailed)throw BAD();
    const generation=this.epoch;
    let p:Principal|null=null;
    try{p=await this.verifyMain();}catch{p=null;/* Verification failed: existing revoke/deny guard handles null. */}
    if(generation!==this.epoch)throw BAD();
    if(!validPrincipal(p)||this.active&&(p.uid!==this.active.uid||p.session!==this.active.session)){this.revoke();throw BAD();}
    this.active={uid:p.uid,session:p.session};
    const lease=Object.freeze({uid:p.uid,session:p.session,expiresAt:p.expiresAt,epoch:generation});
    this.leases.add(lease);this.armExpiry(p.expiresAt);return lease;
  }
  current(lease:Lease):boolean{
    if(this.shutdownFailed||!this.leases.has(lease)||lease.epoch!==this.epoch||lease.uid!==this.active?.uid||lease.session!==this.active?.session)return false;
    if(lease.expiresAt<=Date.now()||this.deadline<=Date.now()){this.revoke();return false;}
    return true;
  }
  async recheck(lease:Lease):Promise<boolean>{
    if(!this.current(lease))return false;
    let p:Principal|null=null;
    try{p=await this.verifyMain();}catch{p=null;/* Verification failed: existing revoke/deny guard handles null. */}
    if(!this.current(lease))return false;
    if(!validPrincipal(p)||p.uid!==lease.uid||p.session!==lease.session){this.revoke();return false;}
    this.armExpiry(p.expiresAt);
    return this.current(lease);
  }
}
