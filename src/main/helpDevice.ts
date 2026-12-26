/** DORMANT native signer/client. No IPC, URL, credentials or automatic network call is registered. */
import {generateKeyPairSync,sign,type KeyObject} from 'node:crypto';
import {performance} from 'node:perf_hooks';
import {setTimeout as delay} from 'node:timers/promises';
import type {HelpIdentity,HelpScope,HelpSnapshot,HelpSurfaceView,HelpSurfaceState,HelpTileId} from '../renderer/social/helpConsent';
const DOMAIN='timor-help-broker/v1';
type PublicKey={kty:'EC';crv:'P-256';x:string;y:string};
export type HelpOperation='touch'|'availability'|'request'|'current'|'read'|'accept'|'consent'|'heartbeat'|'pause'|'resume'|'stop'|'action'|'deviceClose';
export type HelpTile=HelpTileId;
export interface HelpAction {scope:HelpScope;sequence:number;tile:HelpTile;operation:'highlight'|'choose';at:number;expiresAt:number;}
export type BrokerReply=Partial<HelpSnapshot>&{ok?:boolean;none?:boolean;ended?:boolean;action?:HelpAction;surface?:HelpSurfaceView};
/** The transport is a separately reviewed client for the exact callable, authenticated as current user.
 * It must not be a renderer-supplied URL or arbitrary network proxy. No bearer token is stored here. */
export type HelpCallable=(request:object)=>Promise<unknown>;
/** Future trusted main-process auth adapter. Epoch must change synchronously on account/device/sign-in revocation.
 * It is NOT a renderer assertion or hardware attestation. Do not construct it from generic IPC/chat metadata. */
export interface HelpAuthSnapshot {readonly uid:string;readonly ownerUid:string;readonly epoch:string;}
export interface HelpAuthLease {current():HelpAuthSnapshot|null; onChange(listener:()=>void):()=>void;}

const id=(s:unknown):s is string=>typeof s==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(s);
function canonical(x:unknown):string{
 if(x===null||typeof x==='boolean'||typeof x==='string'||Number.isSafeInteger(x))return JSON.stringify(x);
 if(Array.isArray(x))return '['+x.map(canonical).join(',')+']';
 if(!x||typeof x!=='object'||![Object.prototype,null].includes(Object.getPrototypeOf(x)))throw Error('invalid canonical data');
 const r=x as Record<string,unknown>;return '{'+Object.keys(r).sort().map(k=>JSON.stringify(k)+':'+canonical(r[k])).join(',')+'}';
}
export class HelpDeviceClient {
 private key:KeyObject|null;private publicKey:PublicKey;private device='';private generation='';private seq=0;private expiresAt=0;private closed=false;private queue:Promise<unknown>=Promise.resolve();private completedAt=-Infinity;private commandEpoch=0;private authOff:(()=>void)|null=null;private revokedListeners=new Set<()=>void>();
 private constructor(private auth:HelpAuthLease,private readonly initial:HelpAuthSnapshot,private call:HelpCallable){
  if(!id(initial.uid)||!id(initial.ownerUid)||!id(initial.epoch)||typeof call!=='function')throw Error('trusted account required');const pair=generateKeyPairSync('ec',{namedCurve:'prime256v1'});this.key=pair.privateKey;
  const jwk=pair.publicKey.export({format:'jwk'});if(jwk.kty!=='EC'||jwk.crv!=='P-256'||!jwk.x||!jwk.y)throw Error('invalid device key');this.publicKey={kty:'EC',crv:'P-256',x:jwk.x,y:jwk.y};
 }
 /** Called only by reviewed native bootstrap after verifying local signed-in identity. */
 static async connect(auth:HelpAuthLease,call:HelpCallable):Promise<HelpDeviceClient>{
  const first=auth.current();if(!first)throw Error('trusted account required');const initial=Object.freeze({...first}),{uid,ownerUid}=initial;
  const client=new HelpDeviceClient(auth,initial,call);
  try{const off=auth.onChange(()=>{if(!client.sameAuth())client.close();});if(client.closed){off();throw Error('account changed');}client.authOff=off;
   if(!client.sameAuth())throw Error('account changed');
   const c=await call({action:'issueDevice',publicKey:client.publicKey}) as {challenge?:unknown;nonce?:unknown;expiresAt?:unknown};
   if(!id(c?.challenge)||!id(c.nonce)||typeof c.expiresAt!=='number'||c.expiresAt<=Date.now()||c.expiresAt>Date.now()+30_000)throw Error('invalid registration challenge');
   if(!client.sameAuth()||client.closed)throw Error('account changed');
   const signature=client.proof([DOMAIN,'register',uid,c.challenge,c.nonce,client.publicKey]);
   const d=await call({action:'registerDevice',challenge:c.challenge,signature}) as {device?:unknown;generation?:unknown;expiresAt?:unknown;ownerUid?:unknown};
   if(!client.sameAuth()||client.closed||!id(d?.device)||!id(d.generation)||d.ownerUid!==ownerUid||typeof d.expiresAt!=='number'||d.expiresAt<=Date.now()||d.expiresAt>Date.now()+30*60*1000)throw Error('invalid device registration');
   client.device=d.device;client.generation=d.generation;client.expiresAt=d.expiresAt;return client;
  }catch(e){client.close();throw e;}
 }
 private sameAuth():boolean{try{const now=this.auth.current();return !!now&&now.uid===this.initial.uid&&now.ownerUid===this.initial.ownerUid&&now.epoch===this.initial.epoch;}catch{return false;}}
 private proof(body:unknown):string{if(!this.key||this.closed)throw Error('device closed');return sign('sha256',Buffer.from(canonical(body)),{key:this.key,dsaEncoding:'ieee-p1363'}).toString('base64url');}
 identity():HelpIdentity{return {uid:this.initial.uid,ownerUid:this.initial.ownerUid,device:this.device,verified:!this.closed&&this.sameAuth()&&!!this.device&&this.expiresAt>Date.now()};}
 onRevoked(cb:()=>void):()=>void{if(this.closed){cb();return ()=>undefined;}this.revokedListeners.add(cb);return()=>this.revokedListeners.delete(cb);}
 /** Main process only. Do not expose a generic signer/call through IPC. Exact transport failure is terminal. */
 command(op:HelpOperation,payload:Record<string,unknown>):Promise<BrokerReply>{
  const epoch=this.commandEpoch;const task=this.queue.then(async()=>{
   if(this.closed||!this.sameAuth()||epoch!==this.commandEpoch||this.expiresAt<=Date.now())throw Error('device expired');
   // Pace from completion, not request start. The next server command can never intentionally
   // arrive before the prior response + rate interval; local Stop never waits on this queue.
   const wait=Math.ceil(35-(performance.now()-this.completedAt));if(wait>0)await delay(wait);
   if(this.closed||!this.sameAuth()||epoch!==this.commandEpoch||this.expiresAt<=Date.now())throw Error('device expired');
   const at=Date.now(),seq=++this.seq;
   if(canonical(payload).length>1024)throw Error('payload too large');
   const signature=this.proof([DOMAIN,'command',this.initial.uid,this.device,this.generation,seq,at,op,payload]);
   const reply=await this.call({action:'command',op,device:this.device,generation:this.generation,seq,at,payload,signature});
   this.completedAt=performance.now();
   if(this.closed||!this.sameAuth()||epoch!==this.commandEpoch||this.expiresAt<=Date.now()||!reply||typeof reply!=='object'||Array.isArray(reply))throw Error('stale or invalid broker reply');return reply as BrokerReply;
  }).catch((e)=>{this.close();throw e;});this.queue=task.catch(()=>undefined);return task;
 }
 scoped(op:Exclude<HelpOperation,'touch'|'availability'|'request'|'current'|'action'|'deviceClose'>,scope:HelpScope){return this.command(op,{request:scope.request,generation:scope.generation});}
 heartbeatSurface(scope:HelpScope,surface:HelpSurfaceState){return this.command('heartbeat',{request:scope.request,generation:scope.generation,surface:{selected:surface.selected,marker:surface.marker}});}
 close():void{if(this.closed)return;this.closed=true;this.commandEpoch++;this.key=null;this.device='';this.generation='';const off=this.authOff;this.authOff=null;try{off?.();}catch{/* local revocation is terminal */}const listeners=[...this.revokedListeners];this.revokedListeners.clear();for(const cb of listeners){try{cb();}catch{/* revocation already terminal */}}}
}
