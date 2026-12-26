import {useSyncExternalStore} from 'react';
let blocked=false;
const listeners=new Set<()=>void>();
const subscribe=(listener:()=>void)=>{listeners.add(listener);return()=>listeners.delete(listener);};
const snapshot=()=>!blocked;
export function useAssistantAccountBoundaryReady():boolean{return useSyncExternalStore(subscribe,snapshot,snapshot);}
/** Never pass Firebase identifiers to native AI. Stop/reset volatile AI before
 * account transition; failed local reset disables the UI for this renderer lifetime. */
export async function resetLocalAssistantAccount():Promise<void>{
 const api=window.timor?.assistant;if(!api)return;
 try{await api.resetAccount();}catch{blocked=true;for(const listener of listeners)listener();}
}
