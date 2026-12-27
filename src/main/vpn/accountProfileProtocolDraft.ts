import type {NativeVpnIdentity} from './accountAuthorizationDraft';
import type {ProfileEnvelope} from './accountVaultCryptoDraft';

// Pure main-only wire contract for the dormant server sync core. Never accept
// raw renderer commands, paths, URLs, plaintext profiles, account IDs or keys.
const id=(x:unknown):x is string=>typeof x==='string'&&/^[a-f0-9]{32}$/.test(x);
const rev=(x:unknown):x is number=>typeof x==='number'&&Number.isSafeInteger(x)&&x>0;
const b64=(x:unknown,min:number,max:number):x is string=>typeof x==='string'&&x.length<=Math.ceil(max*4/3)&&/^[A-Za-z0-9_-]+$/.test(x)&&Buffer.from(x,'base64url').length>=min&&Buffer.from(x,'base64url').length<=max&&Buffer.from(x,'base64url').toString('base64url')===x;

function own(raw:unknown,keys:readonly string[]):Readonly<Record<string,unknown>>|null{
  if(!raw||typeof raw!=='object'||Array.isArray(raw)||![Object.prototype,null].includes(Object.getPrototypeOf(raw)))return null;
  const names=Reflect.ownKeys(raw);
  if(names.length!==keys.length||keys.some(k=>!names.includes(k)))return null;
  const out:Record<string,unknown>=Object.create(null);
  for(const name of keys){const d=Object.getOwnPropertyDescriptor(raw,name);if(!d||!d.enumerable||!Object.hasOwn(d,'value'))return null;out[name]=d.value;}
  return Object.freeze(out);
}
function envelope(raw:unknown):Readonly<ProfileEnvelope>|null{
  const c=own(raw,['v','nonce','tag','body']);
  return c&&c.v===1&&b64(c.nonce,12,12)&&b64(c.tag,16,16)&&b64(c.body,1,32768)?Object.freeze({v:1,nonce:c.nonce,tag:c.tag,body:c.body}):null;
}
type KeyRevision=Readonly<{profileId:string;revision:number;keyId:string}>;
export type VpnProfileRequest=
  | Readonly<{op:'list';payload:Readonly<Record<string,never>>}>
  | Readonly<{op:'read';payload:Readonly<{profileId:string}>}>
  | Readonly<{op:'put';payload:KeyRevision&Readonly<{ciphertext:Readonly<ProfileEnvelope>}>}>
  | Readonly<{op:'delete';payload:KeyRevision}>;
export type VpnCloseRequest=Readonly<{op:'close';payload:Readonly<Record<string,never>>}>;
export type VpnProfileOrCloseRequest=VpnProfileRequest|VpnCloseRequest;
type CommandBase=Readonly<{session:string;nonce:string;deviceKeyId:string;generation:string;sequence:number;at:number}>;
export type NativeVpnProfileCommand=CommandBase&VpnProfileOrCloseRequest&Readonly<{signature:string}>;
export type VpnProfileRecord=Readonly<KeyRevision&{tombstone:boolean;ciphertext:Readonly<ProfileEnvelope>|null}>;
export type VpnProfileReply=Readonly<{keyId:string;profiles:readonly VpnProfileRecord[]}>|Readonly<{keyId:string;profile:VpnProfileRecord|null}>;

export function parseProfileRequest(raw:unknown):VpnProfileRequest|null{
  const request=own(raw,['op','payload']);if(!request)return null;
  if(request.op==='list')return own(request.payload,[])?Object.freeze({op:'list',payload:Object.freeze({})}):null;
  if(request.op==='read'){
    const p=own(request.payload,['profileId']);return p&&id(p.profileId)?Object.freeze({op:'read',payload:Object.freeze({profileId:p.profileId})}):null;
  }
  if(request.op!=='put'&&request.op!=='delete')return null;
  const p=own(request.payload,['profileId','revision','keyId',...(request.op==='put'?['ciphertext']:[])]);
  if(!p||!id(p.profileId)||!id(p.keyId)||!rev(p.revision))return null;
  const b={profileId:p.profileId,revision:p.revision,keyId:p.keyId};
  if(request.op==='delete')return Object.freeze({op:'delete',payload:Object.freeze(b)});
  const c=envelope(p.ciphertext);
  return c?Object.freeze({op:'put',payload:Object.freeze({...b,ciphertext:c})}):null;
}
export function nativeVpnProfileBytes(subject:NativeVpnIdentity,fields:CommandBase,request:VpnProfileOrCloseRequest):Buffer{
  // Exactly the server's commandBytes contract; no free-form params.
  const w=request.op==='list'||request.op==='close'?[]:request.op==='read'?[request.payload.profileId]:request.op==='delete'?[request.payload.profileId,request.payload.revision,request.payload.keyId]:[request.payload.profileId,request.payload.revision,request.payload.keyId,request.payload.ciphertext.v,request.payload.ciphertext.nonce,request.payload.ciphertext.tag,request.payload.ciphertext.body];
  return Buffer.from(JSON.stringify(['timor/vpn/account-command/v1',subject.uid,subject.authTime,fields.session,fields.nonce,fields.deviceKeyId,fields.generation,fields.sequence,fields.at,request.op,w]),'utf8');
}
function record(raw:unknown,keyId:string):VpnProfileRecord|null{
  const p=own(raw,['profileId','revision','keyId','tombstone','ciphertext']);
  if(!p||!id(p.profileId)||!rev(p.revision)||p.keyId!==keyId||typeof p.tombstone!=='boolean')return null;
  const c=p.tombstone?p.ciphertext===null?null:undefined:envelope(p.ciphertext)??undefined;
  return c===undefined?null:Object.freeze({profileId:p.profileId,revision:p.revision,keyId,tombstone:p.tombstone,ciphertext:c});
}
function records(raw:unknown,keyId:string):readonly VpnProfileRecord[]|null{
  // Dense own data only; never invoke array accessors or accept extra fields.
  if(!Array.isArray(raw)||Object.getPrototypeOf(raw)!==Array.prototype||raw.length>128||Reflect.ownKeys(raw).length!==raw.length+1)return null;
  const out:VpnProfileRecord[]=[],seen=new Set<string>();let active=0;
  for(let i=0;i<raw.length;i++){
    const d=Object.getOwnPropertyDescriptor(raw,String(i));if(!d||!d.enumerable||!Object.hasOwn(d,'value'))return null;
    const r=record(d.value,keyId);if(!r||seen.has(r.profileId)||!r.tombstone&&++active>12)return null;
    seen.add(r.profileId);out.push(r);
  }
  return Object.freeze(out);
}
const eqEnvelope=(a:Readonly<ProfileEnvelope>,b:Readonly<ProfileEnvelope>)=>a.v===b.v&&a.nonce===b.nonce&&a.tag===b.tag&&a.body===b.body;

/** Service response comes from the authenticated native transport (not a renderer).
 * Verify exact shape and request equality; encrypted profile data still requires
 * AES-GCM account binding before use. The current service does not sign profile
 * replies: a reviewed authenticated HTTPS adapter is an activation requirement. */
export function parseProfileReply(request:VpnProfileRequest,raw:unknown):VpnProfileReply|null{
  if(request.op==='list'){
    const p=own(raw,['keyId','profiles']);if(!p||!id(p.keyId))return null;
    const list=records(p.profiles,p.keyId);return list?Object.freeze({keyId:p.keyId,profiles:list}):null;
  }
  const p=own(raw,['keyId','profile']);if(!p||!id(p.keyId))return null;
  if(request.op==='read'&&p.profile===null)return Object.freeze({keyId:p.keyId,profile:null});
  const r=record(p.profile,p.keyId);if(!r||r.profileId!==request.payload.profileId)return null;
  if(request.op!=='read'){
    if(r.keyId!==request.payload.keyId||r.revision!==request.payload.revision)return null;
    if(request.op==='delete'?!r.tombstone:r.tombstone||!r.ciphertext||!eqEnvelope(r.ciphertext,request.payload.ciphertext))return null;
  }
  return Object.freeze({keyId:p.keyId,profile:r});
}
export function parseCloseReply(raw:unknown):boolean{return own(raw,['closed'])?.closed===true;}
