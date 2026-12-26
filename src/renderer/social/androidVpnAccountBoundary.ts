import {Capacitor,registerPlugin} from '@capacitor/core';
import {beforeAuthStateChanged} from 'firebase/auth';
import {auth} from './firebase';
import {boundedAndroidVpnCancel,type AndroidVpnCancelReply} from '../../shared/androidVpnAccountBoundary';
// No enable, UID, token, signed receipt, prepare, profile or connection method exposed here.
const native=registerPlugin<{cancelVpnAccountAccess():Promise<AndroidVpnCancelReply>}>('Timor');
/** Must be invoked before existing logout awaits and Firebase identity changes.
 * Production Android VPN does not own any resource: absent/old APK or reset failure
 * cannot block ordinary auth and cannot habilitate VPN. Future live provider must
 * replace this with proven native stop/receipt revocation contract. */
export async function resetAndroidVpnBeforeAuth():Promise<void>{
 if(Capacitor.getPlatform()!=='android')return;
 await boundedAndroidVpnCancel(()=>native.cancelVpnAccountAccess());
}
let installed=false;
export function installAndroidVpnAccountBoundary():void{
 if(installed||Capacitor.getPlatform()!=='android')return;
 installed=true;
 try{beforeAuthStateChanged(auth,resetAndroidVpnBeforeAuth,()=>{void resetAndroidVpnBeforeAuth();});}catch{/* optional locked service never changes ordinary auth */}
}
