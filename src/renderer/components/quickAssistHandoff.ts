/** Local instructions only. No account IDs, codes, network/remote session, or OS input. */
export const QUICK_ASSIST_GUIDE='https://support.microsoft.com/en-us/windows/apps/solve-pc-problems-remotely-using-quick-assist';
export const QUICK_ASSIST_STORE='https://apps.microsoft.com/detail/9p7bp5vnwkx5';
export type QuickAssistRole='recipient'|'helper';
export type HelpPlatform='checking'|'windows'|'unavailable';
/** No user-agent guessing; only the existing native packaged Windows attestation. */
export async function resolveQuickAssistPlatform(check:()=>unknown):Promise<HelpPlatform>{
 try{return await check()===true?'windows':'unavailable';}catch{return 'unavailable';}
}
export type QuickAssistLink='guide'|'store';
export type QuickAssistState=Readonly<{role:QuickAssistRole|null;trusted:boolean;prepared:boolean}>;
export const INITIAL_QUICK_ASSIST:QuickAssistState=Object.freeze({role:null,trusted:false,prepared:false});
export type QuickAssistEvent={kind:'role';role:QuickAssistRole}|{kind:'trust';value:boolean}|{kind:'prepare'}|{kind:'reset'};
export function changeQuickAssist(state:QuickAssistState,event:QuickAssistEvent,trustedGesture:boolean):QuickAssistState{
 if(!trustedGesture)return state;
 switch(event.kind){
  case 'role':return event.role==='recipient'||event.role==='helper'?{role:event.role,trusted:false,prepared:false}:state;
  case 'trust':return state.role?{role:state.role,trusted:event.value,prepared:false}:state;
  case 'prepare':return state.role&&state.trusted?{...state,prepared:true}:state;
  case 'reset':return INITIAL_QUICK_ASSIST;
 }
}
/** An explicit local click can only open one pinned official HTTPS URL. The
 * returned value says where to read/open Quick Assist, NOT that a session exists. */
export function quickAssistLink(state:QuickAssistState,kind:QuickAssistLink,trustedGesture:boolean):string|null{
 if(!trustedGesture||!state.role||!state.trusted||!state.prepared)return null;
 return kind==='guide'?QUICK_ASSIST_GUIDE:kind==='store'?QUICK_ASSIST_STORE:null;
}
