/** QA-ONLY inert adapter: no native removal, no updater, no arbitrary path cleanup.
 * Exactly the interface consumed by the reviewed product assistantTemp.
 * A false disposal MUST classify as AssistantCleanupFailure in the runner. */
import type {BigIntStats} from 'node:fs';
import type {CleanupHandleOps} from './updateCleanup';
export interface AssistantCleanupOps extends CleanupHandleOps{
 removeCaptured?(root:string,rootId:BigIntStats,file:string,stamp:BigIntStats):Promise<boolean>;
}
export const assistantCleanupOps:AssistantCleanupOps={
 async inspect(paths){return paths.map(()=>null);},
 async remove(files){return files.map(()=>false);},
};
