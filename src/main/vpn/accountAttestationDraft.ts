import {createHash,createPublicKey,randomBytes,verify,type KeyObject} from 'node:crypto';

// Deliberately unreachable: no production import, IPC, endpoint, signer or enrollment adapter.
export const VPN_ACCOUNT_ATTESTATION_ENABLED=false as const;
const DOMAIN='timor/vpn/account-attestation/v1', TTL=30_000;
const id=(x:unknown):x is string=>typeof x==='string'&&/^[a-f0-9]{32}$/.test(x);
const uid=(x:unknown):x is string=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(x)&&!/^__.*__$/.test(x);
const hash=(x:unknown):x is string=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
function ownData(x:unknown,keys:string[]):Readonly<Record<string,unknown>>|null{
 if(!x||typeof x!=='object'||Array.isArray(x)||![Object.prototype,null].includes(Object.getPrototypeOf(x)))return null;
 const own=Reflect.ownKeys(x);if(own.length!==keys.length||own.some(k=>typeof k!=='string'||!keys.includes(k)))return null;
 const out:Record<string,unknown>=Object.create(null);for(const k of keys){const d=Object.getOwnPropertyDescriptor(x,k);if(!d||!d.enumerable||!Object.hasOwn(d,'value'))return null;out[k]=d.value;}
 return Object.freeze(out);
}
const exact=(x:unknown,keys:string[]):x is Record<string,unknown>=>ownData(x,keys)!==null;
const time=(x:unknown):x is number=>typeof x==='number'&&Number.isSafeInteger(x)&&x>0;
const signature=(x:unknown):x is string=>typeof x==='string'&&/^[A-Za-z0-9_-]{86}$/.test(x)&&Buffer.from(x,'base64url').length===64&&Buffer.from(x,'base64url').toString('base64url')===x;
export type VpnAttestationBody={v:1;aud:'timor-launcher-vpn';uid:string;session:string;nonce:string;deviceKeyId:string;generation:string;issuedAt:number;expiresAt:number;authTime:number;gateOpen:true;vpnAllowed:true};
type Challenge=Readonly<{session:string;nonce:string;deviceKeyId:string;generation:string;epoch:number;deadline:number}>;
export type VpnExpectedIdentity=Readonly<{uid:string;authTime:number}>;
export type VpnAttestedPrincipal=Readonly<{uid:string;session:string;expiresAt:number;gateOpen:true;vpnAllowed:true}>;
const fields=['v','aud','uid','session','nonce','deviceKeyId','generation','issuedAt','expiresAt','authTime','gateOpen','vpnAllowed'];
export function vpnAttestationBytes(b:VpnAttestationBody):Buffer{return Buffer.from(JSON.stringify([DOMAIN,b.v,b.aud,b.uid,b.session,b.nonce,b.deviceKeyId,b.generation,b.issuedAt,b.expiresAt,b.authTime,b.gateOpen,b.vpnAllowed]),'utf8');}
function valid(b:unknown,now:number):b is VpnAttestationBody{return exact(b,fields)&&b.v===1&&b.aud==='timor-launcher-vpn'&&uid(b.uid)&&id(b.session)&&id(b.nonce)&&hash(b.deviceKeyId)&&id(b.generation)&&time(b.issuedAt)&&time(b.expiresAt)&&time(b.authTime)&&b.authTime<=Math.floor(b.issuedAt/1000)&&b.issuedAt<=now&&b.expiresAt>now&&b.expiresAt<=b.issuedAt+TTL&&b.gateOpen===true&&b.vpnAllowed===true;}
export function vpnDeviceId(key:KeyObject):string{return createHash('sha256').update(key.export({type:'spki',format:'der'})).digest('hex');}
/** Testable main-owned verifier. Construct only with a reviewed immutable build pin and an
 * enrolled native key; never take these inputs from IPC. It does NOT attest hardware or prove
 * a renderer sign-in. Native device proof is separately checked by the server before signing. */
export class VpnAttestationVerifierDraft{
 private epoch=0;private session=randomBytes(16).toString('hex');private pending:Challenge|null=null;private boundUid:string|null=null;private nativeId:string;private pin:KeyObject;private accepted=new WeakMap<VpnAttestedPrincipal,{epoch:number;deadline:number}>();
 constructor(nativePublic:KeyObject,pinnedSignerPem:string,pinnedSignerHash:string,private readonly generation:string,private readonly wall=()=>Date.now(),private readonly mono=()=>performance.now()){
  if(nativePublic.type!=='public'||nativePublic.asymmetricKeyType!=='ec'||nativePublic.asymmetricKeyDetails?.namedCurve!=='prime256v1'||!id(generation)||!hash(pinnedSignerHash))throw Error('VPN attestation unavailable');
  this.pin=createPublicKey(pinnedSignerPem);if(this.pin.asymmetricKeyType!=='ec'||this.pin.asymmetricKeyDetails?.namedCurve!=='prime256v1'||vpnDeviceId(this.pin)!==pinnedSignerHash)throw Error('VPN attestation unavailable');
  this.nativeId=vpnDeviceId(nativePublic);
 }
 /** Main generates challenge. Native signer must sign exact request and monotonic device sequence;
  * it never signs arbitrary renderer input. Only this public challenge leaves main. */
 challenge():Challenge{const c=Object.freeze({session:this.session,nonce:randomBytes(16).toString('hex'),deviceKeyId:this.nativeId,generation:this.generation,epoch:this.epoch,deadline:this.mono()+5_000});this.pending=c;return c;}
 revoke():void{this.epoch++;this.pending=null;this.boundUid=null;this.accepted=new WeakMap();this.session=randomBytes(16).toString('hex');}
 /** Same process challenge identity + one-use + native device pin + pinned service signature.
  * Epoch/local stop must additionally bind every later secret use, not merely this initial check. */
 verify(c:Challenge,raw:unknown,expected:VpnExpectedIdentity):VpnAttestedPrincipal|null{
  if(c!==this.pending)return null;this.pending=null;
  try{
   if(c.epoch!==this.epoch||this.mono()>c.deadline)return null;
   const packet=ownData(raw,['body','signature']);if(!packet||!signature(packet.signature))return null;
   const b=ownData(packet.body,fields),e=ownData(expected,['uid','authTime']);if(!b||!valid(b,this.wall())||!e||!uid(e.uid)||!time(e.authTime)||b.uid!==e.uid||b.authTime!==e.authTime)return null;
   if(b.session!==c.session||b.nonce!==c.nonce||b.deviceKeyId!==c.deviceKeyId||b.generation!==c.generation||this.boundUid!==null&&this.boundUid!==b.uid)return null;
   if(!verify('sha256',vpnAttestationBytes(b),{key:this.pin,dsaEncoding:'ieee-p1363'},Buffer.from(packet.signature,'base64url')))return null;
   // Compare on both local and monotonic clocks again before returning; do not extend signed expiry.
   if(this.epoch!==c.epoch||this.mono()>c.deadline||b.expiresAt<=this.wall())return null;
   this.boundUid=b.uid;const principal=Object.freeze({uid:b.uid,session:b.session,expiresAt:b.expiresAt,gateOpen:true as const,vpnAllowed:true as const});
   this.accepted.set(principal,{epoch:this.epoch,deadline:this.mono()+Math.max(0,b.expiresAt-this.wall())});return principal;
  }catch{return null;}
 }
 /** Check before/after any await in future composition, including wall-clock rollback. */
 current(p:VpnAttestedPrincipal):boolean{const a=this.accepted.get(p);return !!a&&a.epoch===this.epoch&&p.session===this.session&&p.uid===this.boundUid&&p.expiresAt>this.wall()&&a.deadline>this.mono();}
}

/** Production has no constructor until reviewed trusted native signer/adapter exists. */
export function createProductionVpnAttestation():never{throw Error('VPN account attestation disabled');}
