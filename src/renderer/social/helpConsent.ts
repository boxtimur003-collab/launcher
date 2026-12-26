/** Default-deny help-session UI contract. No transport, capture or input privilege is implemented here. */
export const HELP_WINDOW_SCOPE='launcher-window' as const;
export const HELP_REQUEST_TTL_MS=30_000;
export const HELP_SESSION_TTL_MS=10*60*1000;
export const HELP_HEARTBEAT_TTL_MS=5_000;
export type HelpPhase='requested'|'helper-accepted'|'active'|'paused'|'ended';
export interface HelpIdentity {uid:string;device:string;ownerUid:string;verified:boolean;}
export interface HelpScope {request:string;generation:string;hostUid:string;hostDevice:string;helperUid:string;helperDevice:string;target:typeof HELP_WINDOW_SCOPE;}
export const HELP_TILES=['launcher','minecraft','java','connection'] as const;
export type HelpTileId=(typeof HELP_TILES)[number];
export interface HelpSurfaceState{selected:HelpTileId|null;marker:HelpTileId|null;}
export interface HelpSemanticAction{scope:HelpScope;sequence:number;tile:HelpTileId;operation:'highlight'|'choose';at:number;expiresAt:number;}
export interface HelpSurfaceView extends HelpSurfaceState{scope:HelpScope;sequence:number;at:number;expiresAt:number;}
export interface HelpChildReady{v:1;kind:'native-help-child';scope:HelpScope;phase:'active'|'paused';localEpoch:number;focused:true;checkedAt:number;expiresAt:number;}
export interface HelpWindowGrant{snapshot:HelpSnapshot;childReady:HelpChildReady;}
export interface HelpSnapshot {scope:HelpScope;phase:HelpPhase;expiresAt:number;hostHeartbeat:number;helperHeartbeat:number;reason?:string;}
const id=(s:unknown):s is string=>typeof s==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(s);
const fields=['request','generation','hostUid','hostDevice','helperUid','helperDevice','target'] as const;
export function validHelpScope(x:unknown):x is HelpScope{
 if(!x||typeof x!=='object'||Object.keys(x).length!==fields.length)return false;const s=x as HelpScope;
 return fields.every(k=>Object.hasOwn(s,k)&&id(s[k]))&&s.hostUid!==s.helperUid&&s.target===HELP_WINDOW_SCOPE;
}
export function sameHelpScope(a:HelpScope,b:unknown):b is HelpScope{return validHelpScope(b)&&fields.every(k=>a[k]===b[k]);}
export function canRequestHelp(identity:HelpIdentity|null,profileUid:string,acceptedFriend:boolean):boolean{
 return Boolean(identity?.verified&&id(identity.uid)&&id(identity.device)&&id(identity.ownerUid)&&acceptedFriend&&identity.uid!==identity.ownerUid&&profileUid===identity.ownerUid);
}
export function helpRole(identity:HelpIdentity|null,scope:HelpScope):'host'|'helper'|null{
 if(!identity?.verified||!validHelpScope(scope)||scope.helperUid!==identity.ownerUid)return null;
 if(identity.uid===scope.hostUid&&identity.device===scope.hostDevice)return 'host';
 if(identity.uid===scope.helperUid&&identity.device===scope.helperDevice&&identity.uid===identity.ownerUid)return 'helper';
 return null;
}
export function currentHelpSnapshot(identity:HelpIdentity|null,s:HelpSnapshot,now:number):boolean{
 if(!helpRole(identity,s?.scope)||!['requested','helper-accepted','active','paused','ended'].includes(s.phase)||!Number.isSafeInteger(now)||now<0||!Number.isSafeInteger(s.expiresAt)||s.expiresAt<=now)return false;
 const pending=s.phase==='requested'||s.phase==='helper-accepted';
 if(s.expiresAt-now>(pending?HELP_REQUEST_TTL_MS:HELP_SESSION_TTL_MS))return false;
 if(s.phase==='active'||s.phase==='paused')return [s.hostHeartbeat,s.helperHeartbeat].every(t=>Number.isSafeInteger(t)&&t>=0&&t<=now&&now-t<HELP_HEARTBEAT_TTL_MS);
 return true;
}
export function currentHelpSurface(identity:HelpIdentity|null,s:HelpSnapshot,view:unknown,now:number):view is HelpSurfaceView{
 if(!view||typeof view!=='object'||Object.keys(view).sort().join(',')!==['scope','sequence','selected','marker','at','expiresAt'].sort().join(','))return false;
 const v=view as HelpSurfaceView;
 return s.phase==='active'&&helpRole(identity,s.scope)==='helper'&&currentHelpSnapshot(identity,s,now)&&sameHelpScope(s.scope,v.scope)&&Number.isSafeInteger(v.sequence)&&v.sequence>0&&[v.selected,v.marker].every(t=>t===null||HELP_TILES.includes(t))&&Number.isSafeInteger(v.at)&&Number.isSafeInteger(v.expiresAt)&&v.at<=now&&v.expiresAt>now&&v.expiresAt<=v.at+1800;
}
/** A one-shot, exact-schema instruction for the isolated help tiles; not OS input. */
export function currentHelpAction(scope:HelpScope,action:unknown,lastSequence:number,now:number):action is HelpSemanticAction{
 if(!action||typeof action!=='object'||Array.isArray(action)||![Object.prototype,null].includes(Object.getPrototypeOf(action))||Object.keys(action).sort().join(',')!==['scope','sequence','tile','operation','at','expiresAt'].sort().join(','))return false;
 const a=action as HelpSemanticAction;
 return validHelpScope(scope)&&sameHelpScope(scope,a.scope)&&HELP_TILES.includes(a.tile)&&['highlight','choose'].includes(a.operation)&&Number.isSafeInteger(lastSequence)&&lastSequence>=0&&Number.isSafeInteger(a.sequence)&&a.sequence>lastSequence&&Number.isSafeInteger(now)&&now>=0&&Number.isSafeInteger(a.at)&&a.at>=0&&a.at<=now&&Number.isSafeInteger(a.expiresAt)&&a.expiresAt>now&&a.expiresAt-a.at<=1000;
}
export function helpSurfaceAfterAction(action:HelpSemanticAction):HelpSurfaceState{
 return action.operation==='choose'?{selected:action.tile,marker:null}:{selected:null,marker:action.tile};
}
/** Display-side verification of a fresh native child-ready attestation. Not an authorization boundary: the native gate independently enforces focus/lease/stop. */
export function validHelpChildReady(identity:HelpIdentity|null,s:HelpSnapshot,a:unknown,now:number):a is HelpChildReady{
 if(!a||typeof a!=='object'||Object.keys(a).sort().join(',')!==['v','kind','scope','phase','localEpoch','focused','checkedAt','expiresAt'].sort().join(','))return false;
 const r=a as HelpChildReady;
 return (s.phase==='active'||s.phase==='paused')&&helpRole(identity,s.scope)==='host'&&currentHelpSnapshot(identity,s,now)&&r.v===1&&r.kind==='native-help-child'&&r.focused===true&&r.phase===s.phase&&sameHelpScope(s.scope,r.scope)&&Number.isSafeInteger(r.localEpoch)&&r.localEpoch>0&&Number.isSafeInteger(r.checkedAt)&&Number.isSafeInteger(r.expiresAt)&&r.checkedAt<=now&&r.expiresAt>now&&r.expiresAt<=r.checkedAt+500;
}
/** Role-specific status text. This presentation does not grant, renew or extend a lease. */
export function helpPhaseLabel(phase:HelpPhase,role:'host'|'helper'):string{
 switch(phase){
 case 'requested':return role==='host'?'Запрос отправлен владельцу. Доступ не разрешён.':'Друг попросил помощи. Доступ не разрешён.';
 case 'helper-accepted':return role==='host'?'Владелец принял запрос. Разрешение на этом устройстве ещё не выдано.':'Запрос принят. Друг должен отдельно разрешить помощь на своём устройстве.';
 case 'active':return 'Активна только схема отдельного окна подсказок. Доступа к компьютеру нет.';
 case 'paused':return 'Помощь на паузе. Мышь и клавиатура остаются у пользователя.';
 case 'ended':return 'Сессия завершена';
 }
}
export function helpStopLabel(phase:HelpPhase,role:'host'|'helper'):string{
 if(phase==='requested'||phase==='helper-accepted')return role==='host'?'Отменить запрос':'Отказаться от помощи';
 return 'Завершить помощь';
}
/** Local terminal latch: never allow delayed backend messages or reconnect to re-enable a stopped grant. */
export class HelpLocalGate {
 private stopped=false;private paused=false;private granted=false;
 constructor(readonly scope:HelpScope){if(!validHelpScope(scope))throw Error('invalid help scope');}
 /** Called only after a trusted native broker has separately confirmed the local human gesture. */
 acceptBrokerGrant(scope:HelpScope):boolean{if(this.stopped||this.granted||!sameHelpScope(this.scope,scope))return false;this.granted=true;return true;}
 remoteMayAct(scope:HelpScope):boolean{return this.granted&&!this.stopped&&!this.paused&&sameHelpScope(this.scope,scope);}
 localInput():void{if(this.granted&&!this.stopped)this.paused=true;}
 localResume(scope:HelpScope):boolean{if(this.stopped||!this.granted||!this.paused||!sameHelpScope(this.scope,scope))return false;this.paused=false;return true;}
 stop():void{this.stopped=true;this.paused=true;this.granted=false;}
 state():'waiting'|'active'|'paused'|'ended'{return this.stopped?'ended':!this.granted?'waiting':this.paused?'paused':'active';}
}
/** Future adapter must be supplied by a reviewed native + authenticated backend; not by chat fields. */
export interface HelpTrustedAdapter {
 readonly identity:HelpIdentity;
 // Server derives sender and target from verified account/device; creates one private chat notice, no access grant.
 requestOwnerHelp(ownerUid:string):Promise<void>;
 acceptAsOwner(scope:HelpScope):Promise<void>;
 // Native broker verifies foreground/UI gesture, current device and exact target; requester confirms separately.
 confirmLocalWindow(scope:HelpScope):Promise<HelpWindowGrant|null>;
 // These close/pause the native capability synchronously, BEFORE asynchronous notification. Never lock physical input.
 stopLocal(scope:HelpScope):void;
 pauseLocal(scope:HelpScope):void;
 resumeLocal(scope:HelpScope):Promise<HelpWindowGrant|null>;
 subscribe(cb:(snapshot:HelpSnapshot|null,childReady:HelpChildReady|null)=>void):()=>void;
 // Optional semantic guide only; no pixels, arbitrary strings, positions or input streams.
 subscribeSurface?(cb:(surface:HelpSurfaceView|null)=>void):()=>void;
 hint?(scope:HelpScope,tile:HelpTileId,operation:'highlight'|'choose'):Promise<void>;
}
