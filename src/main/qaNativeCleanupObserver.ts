/** QA-only observation around the actual build-pinned dedicated synthetic native helper.
 * No fake return, retry, wider path eligibility, or product activation. */
import type {AssistantCleanupOps} from './assistantCleanupOps';
import {encodeCaptured,invokeDedicated} from '../../qwen-qa/dedicated-native-fixture';
import {assistantCleanupOps} from './assistantCleanupOps';
import {assertQaStageForDisposal,markQaRunnerStage,recordQaNativeDisposal} from './qaGuard';
export const qaNativeCleanupFixture:AssistantCleanupOps={...assistantCleanupOps,async removeCaptured(root,rootId,file,stamp){
 assertQaStageForDisposal(root,file);const payload=encodeCaptured(root,rootId,file,stamp);if(!payload)throw Error('Invalid captured request');
 const started=Date.now();markQaRunnerStage('native-remove-start');
 try{const actual=await invokeDedicated(process.cwd(),payload)==='removed';recordQaNativeDisposal(actual,Date.now()-started);return actual;}
 catch(error){recordQaNativeDisposal(false,Date.now()-started);throw error;}
}};
