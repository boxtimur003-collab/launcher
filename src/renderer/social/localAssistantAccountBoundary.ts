import {useSyncExternalStore} from 'react';
import {AssistantAccountBoundary} from '../../shared/assistantAccountBoundary';
const boundary=new AssistantAccountBoundary();
const subscribe=(listener:()=>void)=>boundary.subscribe(listener);
const snapshot=()=>boundary.ready();
export function useAssistantAccountBoundaryReady():boolean{return useSyncExternalStore(subscribe,snapshot,snapshot);}
/** Never pass Firebase identifiers to native AI. Pending reset hides the helper;
 * failure or timeout blocks it for this renderer lifetime, without blocking login. */
export async function resetLocalAssistantAccount():Promise<void>{
 const api=window.timor?.assistant;if(!api)return;
 await boundary.reset(()=>api.resetAccount());
}
