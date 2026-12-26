/** QA-only observation around the actual build-pinned product native helper.
 * No fake return, retry, wider path eligibility, or product activation. */
import type {AssistantCleanupOps} from './assistantCleanupOps';
import {nativeAssistantCleanupFixture} from './assistantCleanupOps';
import {assertQaStageForDisposal,markQaRunnerStage,recordQaNativeDisposal} from './qaGuard';
export const qaNativeCleanupFixture:AssistantCleanupOps={...nativeAssistantCleanupFixture,async removeCaptured(root,rootId,file,stamp){
 assertQaStageForDisposal(root,file);const remove=nativeAssistantCleanupFixture.removeCaptured;if(!remove)throw Error('Missing native captured adapter');
 const started=Date.now();markQaRunnerStage('native-remove-start');
 try{const actual=await remove(root,rootId,file,stamp);recordQaNativeDisposal(actual,Date.now()-started);return actual;}
 catch(error){recordQaNativeDisposal(false,Date.now()-started);throw error;}
}};
