import {randomUUID} from 'node:crypto';
import {AsyncLocalStorage} from 'node:async_hooks';
import {summarizeFailure,type FailureContext,type FailureOperation} from '../shared/assistantCrash';
export interface FailureRecord {epoch:number;id:string;instanceId:string|null;context:FailureContext;expiresAt:number;ramFix:{fromMb:number;toMb:number}|null}
/** Memory only, bounded lifetime and count. Raw strings are never retained. */
export class AssistantFailureRegistry{
 private records=new Map<string,FailureRecord>();
 private epoch=0;
 private readonly boundaryListeners=new Set<()=>void>();
 generation():number{return this.epoch;}
 onBoundary(listener:()=>void):()=>void{this.boundaryListeners.add(listener);return()=>this.boundaryListeners.delete(listener);}
 constructor(private readonly now=Date.now){}
 record(operation:FailureOperation,instanceId:string|null,lines:readonly string[],code?:number|null,ramFix:FailureRecord['ramFix']=null):string{
  this.prune();const id=randomUUID();this.records.set(id,{epoch:this.epoch,id,instanceId,context:summarizeFailure(operation,lines,code),ramFix:operation==='launch'&&instanceId&&ramFix?{fromMb:ramFix.fromMb,toMb:ramFix.toMb}:null,expiresAt:this.now()+10*60_000});
  while(this.records.size>16){const old=this.records.keys().next().value;if(old)this.records.delete(old);else break;}
  return id;
 }
 get(id:string):FailureRecord|null{this.prune();const record=typeof id==='string'?this.records.get(id):undefined;return record&&record.epoch===this.epoch?structuredClone(record):null;}
 forget(id:string):void{this.records.delete(id);}
 clear():void{this.records.clear();this.epoch++;for(const listener of this.boundaryListeners)listener();}
 clearInstance(id:string):void{for(const [key,r] of this.records)if(r.instanceId===id)this.records.delete(key);}
 private prune():void{for(const [id,r] of this.records)if(r.expiresAt<=this.now())this.records.delete(id);}
}
export const assistantFailures=new AssistantFailureRegistry();
// Only native main-process IPC work receives a capture at operation start.
// Async descendants inherit it; a stale or unbound callback cannot create a fresh failure.
const failureScope=new AsyncLocalStorage<number>();
export function withAssistantFailureScope<T>(fn:()=>T):T{return failureScope.run(assistantFailures.generation(),fn);}
export function currentAssistantFailureScope():number|undefined{return failureScope.getStore();}
export function recordScopedAssistantFailure(epoch:number|undefined,operation:FailureOperation,instanceId:string|null,lines:readonly string[],code?:number|null,ramFix?:FailureRecord['ramFix']):string|undefined{
 if(epoch===undefined||epoch!==assistantFailures.generation())return undefined;
 return assistantFailures.record(operation,instanceId,lines,code,ramFix);
}
