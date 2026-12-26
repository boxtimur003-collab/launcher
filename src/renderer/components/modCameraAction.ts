/** Ordinary single-stream call bridge. No dual-media protocol or capability policy. */
type Kind='camera'|'screen';
interface TrackSource { getVideoTracks(): readonly { readyState:string }[] }
export interface ModRemoteSource<S> {uid:string;kind:Kind;stream:S}
/** Screen first if several friends are showing something. Never use our local camera/screen. */
export function modRemotePreview<S extends TrackSource>(room:unknown,uid:string|null,peers:readonly {uid:string;video:Kind|null;stream:S|null}[]):ModRemoteSource<S>|null{
 if(!room||!uid)return null;
 for(const kind of ['screen','camera'] as const)for(const peer of peers){
  const stream=peer.stream;
  if(peer.uid!==uid&&peer.video===kind&&stream?.getVideoTracks().some(track=>track.readyState==='live'))return{uid:peer.uid,kind,stream};
 }
 return null;
}
export function sameModRemotePreview<S>(a:ModRemoteSource<S>|null,b:ModRemoteSource<S>|null):boolean{
 return a===null||b===null?a===b:a.uid===b.uid&&a.kind===b.kind&&a.stream===b.stream;
}
export const MOD_CALL_OPEN_EVENT='timor:mod-call-open';
export interface ModCallSnapshot<R>{room:R;uid:string;at:number;video:Kind|null}
export function modCallOpenRequest<R>(arg:string,recent:readonly ModCallSnapshot<R>[],room:R|null,uid:string|null,now:number):number|null{
 if(!room||!uid||typeof arg!=='string'||!/^\d{13}$/.test(arg))return null;
 const at=Number(arg);
 if(!Number.isSafeInteger(at)||now<at||now-at>2000)return null;
 return recent.some(entry=>entry.at===at&&entry.room===room&&entry.uid===uid)?at:null;
}
/** Old mods may stop the current camera, never start it. Fresh ON can never interrupt a share. */
export function modCameraRequest<R>(arg:string,recent:readonly ModCallSnapshot<R>[],room:R|null,uid:string|null,video:Kind|null,now:number):'on'|'off'|null{
 if(!room||!uid||video==='screen')return null;
 if(arg==='')return video==='camera'?'off':null;
 const match=/^(\d{13}):(on|off)$/.exec(arg);if(!match)return null;
 const at=modCallOpenRequest(match[1]!,recent,room,uid,now);if(at===null)return null;
 const next=match[2] as 'on'|'off';
 return recent.some(entry=>entry.room===room&&entry.uid===uid&&entry.at===at&&entry.video===video)&&next!==(video==='camera'?'on':'off')?next:null;
}
export function sameModCameraSession<R>(before:{room:R;uid:string;video:Kind|null;started:number},after:{room:R|null;uid:string|null;video:Kind|null|undefined},now:number):boolean{
 return now>=before.started&&now-before.started<=30000&&before.room===after.room&&before.uid===after.uid&&before.video===after.video;
}
export interface OverlayLook {size:'medium'|'small'|'faces'|'mini';x:number;y:number}
export const DEFAULT_OVERLAY_LOOK:OverlayLook={size:'medium',x:.5,y:.02};
const finiteUnit=(v:unknown,fallback:number)=>typeof v==='number'&&Number.isFinite(v)?Math.max(0,Math.min(1,v)):fallback;
export function safeOverlayLook(raw:unknown):OverlayLook{
 const v=raw&&typeof raw==='object'&&!Array.isArray(raw)?raw as Record<string,unknown>:{};
 const size=(['medium','small','faces','mini'] as const).find(s=>s===v.size)??DEFAULT_OVERLAY_LOOK.size;
 return {size,x:finiteUnit(v.x,DEFAULT_OVERLAY_LOOK.x),y:finiteUnit(v.y,DEFAULT_OVERLAY_LOOK.y)};
}
