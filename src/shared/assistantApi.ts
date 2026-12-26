import type {CalibrationResult,CuratedModelId,SetupProgress} from './assistantModelCatalog';
import type { FailureReport } from './assistantCrash';
import type { AssistantBugKind, AssistantHardware } from './buildAssistant';
export interface LocalAssistantState {available:boolean;modelRuntimeReady:boolean;managedDownloadReady:boolean;mutationReady:boolean;settling:boolean;enabled:boolean;busy:boolean;model:{name:string;size:number}|null;canUndo:boolean;recovery:string|null;calibration:CalibrationResult|null;setup:SetupProgress|null;cachedModelId:CuratedModelId|null}
export interface LocalAssistantFacts {name:string;mcVersion:string;loader:string;ramMb:number;hardware:AssistantHardware;running:boolean}
export interface LocalAssistantOffer {token:string;instanceId:string;instanceName:string;expiresAt:number;oldMb:number;newMb:number;usesDefault:boolean;source:'model'|'baseline'}
export interface LocalAssistantApi {
 state():Promise<LocalAssistantState>;
 resetAccount():Promise<void>;
 enable(enabled:boolean):Promise<LocalAssistantState>;
 calibrate():Promise<LocalAssistantState>;
 downloadModel(id:CuratedModelId):Promise<LocalAssistantState>;
 resetSetup():Promise<LocalAssistantState>;
 suspend():Promise<void>;
 pickModel(digest:string):Promise<LocalAssistantState>;
 clearModel():Promise<LocalAssistantState>;
 facts(instanceId:string):Promise<LocalAssistantFacts>;
 propose(instanceId:string,text:string,useModel:boolean):Promise<LocalAssistantOffer|null>;
 diagnose(failureId:string,useModel:boolean):Promise<FailureReport>;
 repairFailure(failureId:string):Promise<LocalAssistantOffer|null>;
 apply(instanceId:string,token:string):Promise<void>;
 undo():Promise<void>;
 stop():Promise<void>;
 draft(instanceId:string,kind:AssistantBugKind):Promise<string>;
}
