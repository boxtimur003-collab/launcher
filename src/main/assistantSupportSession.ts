import {randomUUID} from 'node:crypto';
import {supportQuestion,projectSupportFacts,parseSupportTopic,curatedSupportAnswer,type ConfirmableSupportTopic,type SupportFacts} from '../shared/assistantSupportPolicy';
interface Active {id:string;epoch:number;topic:ConfirmableSupportTopic;facts:SupportFacts|null}
interface Ticket {token:string;epoch:number;topic:ConfirmableSupportTopic;facts:SupportFacts|null;expiresAt:number}
export interface SupportRequest{id:string;prompt:string}
export interface SupportOffer{token:string;topic:ConfirmableSupportTopic;expiresAt:number}
const TTL=60_000;
/** Dormant pure native confirmation policy only; not registered with IPC.
 * Future host must independently enforce hard-false activation/device gate,
 * shared inference drain and visibility/account reset. No text history/logs,
 * model or account access, no actions. Only an opaque local offer. */
export class SupportTopicSession{
 private active:Active|null=null;
 private ticket:Ticket|null=null;
 constructor(private readonly now=Date.now){}
 cancel():void{this.active=null;this.ticket=null;}
 begin(question:unknown,epoch:number,facts?:unknown):SupportRequest|null{
  this.cancel();
  if(!Number.isSafeInteger(epoch)||epoch<0)return null;
  const input=supportQuestion(question);if(!input)return null;
  const safe=facts===undefined?null:projectSupportFacts(facts);if(facts!==undefined&&!safe)return null;
  const id=randomUUID();this.active={id,epoch,topic:input.topic,facts:safe};
  // Plain short user question only; no facts, account ID, raw logs or paths.
  // Caller must not retain this transient prompt after local inference.
  return {id,prompt:input.text};
 }
 accept(id:string,epoch:number,raw:unknown):SupportOffer|null{
  const a=this.active;
  // Stale output cannot clear or publish a newer request.
  if(!a||id!==a.id||epoch!==a.epoch)return null;
  this.active=null;
  const topic=parseSupportTopic(raw);
  if(topic!==a.topic)return null;
  const ticket={token:randomUUID(),epoch:a.epoch,topic:a.topic,facts:a.facts,expiresAt:this.now()+TTL};
  this.ticket=ticket;
  return {token:ticket.token,topic:ticket.topic,expiresAt:ticket.expiresAt};
 }
 confirm(token:string,epoch:number):string|null{
  const t=this.ticket;this.ticket=null; // consume even invalid/expired confirmation
  if(!t||t.token!==token||t.epoch!==epoch||this.now()>=t.expiresAt)return null;
  return curatedSupportAnswer(t.topic,t.facts);
 }
}
