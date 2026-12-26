import type {BigIntStats} from 'node:fs';
import type {CleanupHandleOps} from './updateCleanup';
import {LOCAL_ASSISTANT_NATIVE_CLEANUP_READY} from '../shared/assistantModelCatalog';
import {nativeRemoveCapturedAssistant} from './assistantCleanupNative';
export interface AssistantCleanupOps extends CleanupHandleOps{
 removeCaptured?(root:string,rootId:BigIntStats,file:string,stamp:BigIntStats):Promise<boolean>;
}
/** Test/legacy mock interface remains incapable of arbitrary production cleanup. */
const inert:AssistantCleanupOps={async inspect(paths){return paths.map(()=>null);},async remove(files){return files.map(()=>false);}};
/** Explicit injection only for isolated native QA. No updater adapter, and no
 * generic inspect/remove operation. A future release must separately review
 * activation, cancellation and packaged Windows proof. */
export const nativeAssistantCleanupFixture:AssistantCleanupOps={...inert,removeCaptured:nativeRemoveCapturedAssistant};
export const assistantCleanupOps:AssistantCleanupOps=LOCAL_ASSISTANT_NATIVE_CLEANUP_READY?nativeAssistantCleanupFixture:inert;
