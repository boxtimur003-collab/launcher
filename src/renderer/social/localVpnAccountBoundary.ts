import {useSyncExternalStore} from 'react';
import {beforeAuthStateChanged,type User} from 'firebase/auth';
import {auth} from './firebase';
import {VpnPreviewEpoch} from '../../shared/vpnPreviewEpoch';
export const VPN_ACCOUNT_BOUNDARY='timor:vpn-account-boundary';
const epoch=new VpnPreviewEpoch<User>();
export const localVpnAccountEpoch=()=>epoch.revision();
/** Production legacy profile manager remains unreachable pending trusted device/account attestation. */
export const localVpnAccountReady=()=>false;
const getGatePreview=()=>epoch.visible();
const subscribeGatePreview=(notify:()=>void)=>{window.addEventListener(VPN_ACCOUNT_BOUNDARY,notify);return()=>window.removeEventListener(VPN_ACCOUNT_BOUNDARY,notify);};
export const useVpnGatePreviewOpen=()=>useSyncExternalStore(subscribeGatePreview,getGatePreview,()=>false);
function publish():void{try{window.dispatchEvent(new Event(VPN_ACCOUNT_BOUNDARY));}catch{/* optional read-only UI must never block auth */}}
function revokeLockedNative():boolean{try{return window.timor?.vpn?.resetAccountAccess()===true;}catch{return false;}}
/** Synchronous local invalidation before Firebase changes account; no UID/token transmitted.
 * Native IPC is locked and has no session. A reset fault permanently hides this optional screen;
 * ordinary login/logout must continue with its preexisting behavior. */
export function resetLocalVpnAccountAccess():boolean{
 const ok=epoch.reset(revokeLockedNative);publish();return ok;
}
export function beginLocalVpnGateVerification(user:User):number|null{
 const revision=epoch.begin(user,auth.currentUser,revokeLockedNative);publish();return revision;
}
export function completeLocalVpnGateVerification(user:User,revision:number):boolean{
 const open=epoch.complete(user,auth.currentUser,revision);publish();return open;
}
let installed=false;
export function installLocalVpnAccountBoundary():void{
 if(installed||!window.timor?.vpn)return;
 installed=true;
 // A failed subscription only disables the optional VPN view; no auth exception.
 try{resetLocalVpnAccountAccess();beforeAuthStateChanged(auth,()=>{resetLocalVpnAccountAccess();},()=>{resetLocalVpnAccountAccess();});}
 catch{epoch.reset(()=>false);publish();}
}
