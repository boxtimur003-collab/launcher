
/** Native session/permission/update facade is disabled only in this QA fixture. */
const unavailable=async()=>{throw new Error('QA fixture disables native action')};
export const useNative=()=>{}, useCallUiVisible=()=>{};
export const getLauncherIcon=async()=>({id:'default'}),setLauncherIcon=unavailable;
export const permissionOverview=async()=>({mic:false,camera:false,notifications:false,fullscreen:false,fullscreenRequired:false});
export const requestFeaturePermission=unavailable,showIncomingCallPermissionSettings=unavailable;
export const installUpdate=unavailable,cleanupUpdates=unavailable,openAccountsWebsite=unavailable,googleLogin=unavailable;
export const setSpeaker=unavailable,canUseIncomingCallFullscreen=async()=>false;
