import {randomUUID} from 'node:crypto';
import {summarizeFailure,type FailureContext,type FailureOperation} from '../shared/assistantCrash';
export interface FailureRecord {id:string;instanceId:string|null;context:FailureContext;expiresAt:number;ramFix:{fromMb:number;toMb:number}|null}
/** Memory only, bounded lifetime and count. Raw strings are never retained. */
export class AssistantFailureRegistry{
 private records=new Map<string,FailureRecord>();
 constructor(private readonly now=Date.now){}
 record(operation:FailureOperation,instanceId:string|null,lines:readonly string[],code?:number|null,ramFix:FailureRecord['ramFix']=null):string{
  this.prune();const id=randomUUID();this.records.set(id,{id,instanceId,context:summarizeFailure(operation,lines,code),ramFix:operation==='launch'&&instanceId&&ramFix?{fromMb:ramFix.fromMb,toMb:ramFix.toMb}:null,expiresAt:this.now()+10*60_000});
  while(this.records.size>16){const old=this.records.keys().next().value;if(old)this.records.delete(old);else break;}
  return id;
 }
 get(id:string):FailureRecord|null{this.prune();const record=typeof id==='string'?this.records.get(id):undefined;return record?structuredClone(record):null;}
 forget(id:string):void{this.records.delete(id);}
 clear():void{this.records.clear();}
 clearInstance(id:string):void{for(const [key,r] of this.records)if(r.instanceId===id)this.records.delete(key);}
 private prune():void{for(const [id,r] of this.records)if(r.expiresAt<=this.now())this.records.delete(id);}
}
export const assistantFailures=new AssistantFailureRegistry();
