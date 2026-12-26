import {verify,type KeyObject} from 'node:crypto';
import {performance} from 'node:perf_hooks';
import {VpnAttestationVerifierDraft,type VpnAttestedPrincipal} from './accountAttestationDraft';

// Source-only composition seam. Never import from IPC, preload, renderer, or production main.
export const VPN_ACCOUNT_AUTHORIZATION_ENABLED=false as const;
const BAD=()=>new Error('VPN account authorization unavailable');
const DEADLINE=5_000;
const uidOk=(x:unknown):x is string=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(x)&&!/^__.*__$/.test(x);
const positive=(x:unknown):x is number=>typeof x==='number'&&Number.isSafeInteger(x)&&x>0;
const epochOk=(x:unknown):x is string=>typeof x==='string'&&/^[a-f0-9]{32}$/.test(x);

/** Trusted, main-only auth adapter identity. authEpoch is opaque local identity for one
 * actual authentication lifecycle; not a renderer-provided user ID or session. */
export type NativeVpnIdentity=Readonly<{uid:string;authTime:number;authEpoch:string}>;
type AttestFields=Readonly<{session:string;nonce:string;deviceKeyId:string;generation:string;sequence:number;at:number;op:'attest';payload:Readonly<Record<string,never>>}>;
export type NativeVpnAttestCommand=AttestFields&Readonly<{signature:string}>;
export type VpnAuthorizationLease=Readonly<{uid:string;authTime:number;session:string;expiresAt:number}>;

export interface VpnAuthorizationDraftPorts{
  /** Must be supplied by reviewed native auth lifecycle, not renderer state, a PIN
   * UI, cached policy, or anonymous caller. Return null if no verified principal. */
  readIdentity(signal:AbortSignal):Promise<unknown>;
  /** Durable MAIN/device-owned sequence for this exact enrollment; never guess
   * a new sequence after a lost response. Real recovery is an activation blocker. */
  reserveSequence(identity:NativeVpnIdentity,signal:AbortSignal):Promise<number>;
  /** Dedicated enrolled native key; not raw renderer-signing API. */
  signAttestationCommand(bytes:Buffer,signal:AbortSignal):Promise<Uint8Array>;
  /** Uses its own authenticated Firebase bearer context, never a request UID
   * as authentication. Offline fixture invokes the unchanged server core. */
  exchangeAttestation(command:NativeVpnAttestCommand,signal:AbortSignal):Promise<unknown>;
  /** Actual synchronous local stop/wipe confirmation; false locks until restart.
   * Fixture only today: no production provider is available. */
  stopAndForget():boolean;
}

function identity(raw:unknown):NativeVpnIdentity|null{
  if(!raw||typeof raw!=='object'||Array.isArray(raw)||![Object.prototype,null].includes(Object.getPrototypeOf(raw)))return null;
  const keys=['uid','authTime','authEpoch'];const actual=Reflect.ownKeys(raw);
  if(actual.length!==keys.length||keys.some(k=>!actual.includes(k)))return null;
  const values:Record<string,unknown>=Object.create(null);
  for(const name of keys){const d=Object.getOwnPropertyDescriptor(raw,name);if(!d||!d.enumerable||!Object.hasOwn(d,'value'))return null;values[name]=d.value;}
  return uidOk(values.uid)&&positive(values.authTime)&&epochOk(values.authEpoch)?Object.freeze({uid:values.uid,authTime:values.authTime,authEpoch:values.authEpoch}):null;
}
const same=(a:NativeVpnIdentity,b:NativeVpnIdentity|null):boolean=>!!b&&a.uid===b.uid&&a.authTime===b.authTime&&a.authEpoch===b.authEpoch;

/** Exact v1 attestation command serialization expected by the existing server core.
 * No general signing request or caller-provided payload. */
export function nativeVpnAttestBytes(subject:NativeVpnIdentity,c:AttestFields):Buffer{
  return Buffer.from(JSON.stringify(['timor/vpn/account-command/v1',subject.uid,subject.authTime,c.session,c.nonce,c.deviceKeyId,c.generation,c.sequence,c.at,'attest',[]]),'utf8');
}

/** Joins the already implemented server authority and native receipt verifier.
 * Every new authorize() performs a fresh server check. Leases are own objects and
 * never leave main; consumers must check current before/after each awaited effect.
 * A production provider additionally requires verified stop/pause/heartbeat; not
 * present here. Local logout must call revoke synchronously before auth changes. */
export class VpnAccountAuthorizationDraft{
  private readonly verifier:VpnAttestationVerifierDraft;
  private epoch=0;
  private active:{lease:VpnAuthorizationLease;receipt:VpnAttestedPrincipal}|null=null;
  private bound:NativeVpnIdentity|null=null;
  private previousSequence=0;
  private timer:ReturnType<typeof setTimeout>|null=null;
  private busy=false;
  private sequenceInFlight=false;
  private controller:AbortController|null=null;
  private fault=false;

  constructor(private readonly ports:VpnAuthorizationDraftPorts,private readonly nativePublic:KeyObject,pinPem:string,pinHash:string,generation:string,
    private readonly wall=()=>Date.now(),private readonly mono=()=>performance.now()){
    this.verifier=new VpnAttestationVerifierDraft(nativePublic,pinPem,pinHash,generation,wall,mono);
  }

  blocked():boolean{return this.fault;}
  private clearLease():void{
    if(this.timer)clearTimeout(this.timer);
    this.timer=null;this.active=null;
  }
  /** Immediate local revoke: invalidate before calling the external stop port.
   * An uncertain device command may have consumed its server sequence; do not
   * retry or invent sequence recovery, even after a new local account arrives. */
  revoke():void{
    this.epoch++;
    if(this.sequenceInFlight)this.fault=true;
    this.controller?.abort();this.controller=null;
    this.clearLease();this.bound=null;this.previousSequence=0;this.verifier.revoke();
    try{if(this.ports.stopAndForget()!==true)this.fault=true;}catch{this.fault=true;}
  }
  current(lease:VpnAuthorizationLease):boolean{
    const active=this.active;
    if(this.fault||!active||active.lease!==lease)return false;
    if(!this.verifier.current(active.receipt)){this.revoke();return false;}
    return true;
  }

  /** No caller/renderer parameters. One bounded native command at a time.
   * The returned receipt is useful only until next authorize/revoke/expiry. */
  async authorize():Promise<VpnAuthorizationLease>{
    if(this.fault||this.busy)throw BAD();
    this.busy=true;
    // Keep an old lease's original expiry timer while rechecking, so a stuck
    // refresh cannot keep a native resource alive beyond the previous receipt.
    if(this.active&&!this.current(this.active.lease)){this.busy=false;throw BAD();}
    this.active=null;
    const generation=this.epoch,started=this.wall(),startedMono=this.mono(),controller=new AbortController();
    this.controller=controller;
    let timeout:ReturnType<typeof setTimeout>|null=null;
    const alive=()=>{
      const wall=this.wall(),mono=this.mono();
      if(this.fault||generation!==this.epoch||controller.signal.aborted||wall<started||wall-started>DEADLINE||mono<startedMono||mono-startedMono>DEADLINE)throw BAD();
    };
    const read=async()=>{const result=identity(await this.ports.readIdentity(controller.signal));alive();if(!result||result.authTime>Math.floor(this.wall()/1000))throw BAD();return result;};
    const run=async():Promise<VpnAuthorizationLease>=>{
      const subject=await read();
      if(this.bound&&!same(this.bound,subject))throw BAD(); // no implicit account/session swap
      const c=this.verifier.challenge();
      this.sequenceInFlight=true; // uncertainty starts before durable reservation await
      const sequence=await this.ports.reserveSequence(subject,controller.signal);alive();
      if(!positive(sequence)||this.previousSequence&&sequence!==this.previousSequence+1)throw BAD();
      const fields:AttestFields=Object.freeze({session:c.session,nonce:c.nonce,deviceKeyId:c.deviceKeyId,generation:c.generation,sequence,at:this.wall(),op:'attest',payload:Object.freeze({})});
      const bytes=nativeVpnAttestBytes(subject,fields);
      const raw=await this.ports.signAttestationCommand(Buffer.from(bytes),controller.signal);alive();
      if(!(raw instanceof Uint8Array)||raw.length!==64)throw BAD();
      const proof=Buffer.from(raw);
      if(!verify('sha256',bytes,{key:this.nativePublic,dsaEncoding:'ieee-p1363'},proof))throw BAD();
      const command:NativeVpnAttestCommand=Object.freeze({...fields,signature:proof.toString('base64url')});
      if(!same(subject,await read()))throw BAD();
      const packet=await this.ports.exchangeAttestation(command,controller.signal);alive();
      if(!same(subject,await read()))throw BAD();
      const receipt=this.verifier.verify(c,packet,{uid:subject.uid,authTime:subject.authTime});
      if(!receipt||!this.verifier.current(receipt))throw BAD();
      alive();
      const lease:VpnAuthorizationLease=Object.freeze({uid:receipt.uid,authTime:subject.authTime,session:receipt.session,expiresAt:receipt.expiresAt});
      this.sequenceInFlight=false;this.previousSequence=sequence;this.bound=subject;
      this.clearLease();this.active={lease,receipt};
      const expiryGeneration=this.epoch;
      const expiry=setTimeout(()=>{if(this.epoch===expiryGeneration&&this.timer===expiry)this.revoke();},Math.max(0,Math.min(30_000,receipt.expiresAt-this.wall())));
      this.timer=expiry;expiry.unref();return lease;
    };
    try{
      const deadline=new Promise<never>((_,reject)=>{timeout=setTimeout(()=>reject(BAD()),DEADLINE);});
      const lease=await Promise.race([run(),deadline]);alive();
      if(!this.current(lease))throw BAD();
      return lease;
    }catch{
      if(generation===this.epoch)this.revoke();
      throw BAD();
    }finally{
      if(timeout)clearTimeout(timeout);
      this.busy=false;this.sequenceInFlight=false;
      if(this.controller===controller)this.controller=null;
    }
  }
}

/** No trusted native identity, enrolled signer, token transport, sequence recovery,
 * deployed authority, or verified stop port exists in the production composition. */
export function createProductionVpnAuthorization():never{throw BAD();}
