import {randomUUID} from 'node:crypto';
import {assistantGuideCard,type AssistantGuideTopicId,type AssistantGuideCardId} from '../shared/assistantTopicGuide';
import {selectedSupportQuestion,parseSupportCard,supportCardSchema,supportCardSystemPrompt,type SupportContextId, SUPPORT_PLATFORM} from '../shared/assistantSelectedTopicGrounding';
interface Active {id:string;epoch:number;platform:typeof SUPPORT_PLATFORM;context:SupportContextId;topic:AssistantGuideTopicId;card:AssistantGuideCardId}
interface Ticket {token:string;epoch:number;platform:typeof SUPPORT_PLATFORM;context:SupportContextId;topic:AssistantGuideTopicId;card:AssistantGuideCardId;expiresAt:number}
export interface SupportRequest{id:string;platform:typeof SUPPORT_PLATFORM;context:SupportContextId;topic:AssistantGuideTopicId;prompt:string;system:string;schema:NonNullable<ReturnType<typeof supportCardSchema>>}
export interface SupportOffer{token:string;platform:typeof SUPPORT_PLATFORM;context:SupportContextId;topic:AssistantGuideTopicId;card:AssistantGuideCardId;expiresAt:number}
const TTL=60_000;
/** Dormant pure native selected-topic card policy; no IPC registered. Future
 * host must independently enforce hard-false activation/device gate, shared
 * inference drain, explicit topic selection and visibility/account reset.
 * No raw text retained; no logs, model/account access or actions. */
export class SupportTopicSession{
 private active:Active|null=null;
 private ticket:Ticket|null=null;
 constructor(private readonly now=Date.now){}
 cancel():void{this.active=null;this.ticket=null;}
 begin(platform:unknown,context:unknown,selectedTopic:unknown,question:unknown,epoch:number):SupportRequest|null{
  this.cancel();if(!Number.isSafeInteger(epoch)||epoch<0)return null;
  const input=selectedSupportQuestion(platform,context,selectedTopic,question);if(!input)return null;
  const schema=supportCardSchema(input.platform,input.context,input.topic),system=supportCardSystemPrompt(input.platform,input.context,input.topic);if(!schema||!system)return null;
  const id=randomUUID();this.active={id,epoch,platform:input.platform,context:input.context,topic:input.topic,card:input.card};
  return {id,platform:input.platform,context:input.context,topic:input.topic,prompt:input.text,system,schema};
 }
 accept(id:string,epoch:number,platform:unknown,context:unknown,topic:unknown,raw:unknown):SupportOffer|null{
  const a=this.active;if(!a||id!==a.id)return null;
  this.active=null;if(epoch!==a.epoch||platform!==a.platform||context!==a.context||topic!==a.topic)return null;const card=parseSupportCard(a.platform,a.context,a.topic,raw);if(card!==a.card)return null;
  const ticket={token:randomUUID(),epoch:a.epoch,platform:a.platform,context:a.context,topic:a.topic,card:a.card,expiresAt:this.now()+TTL};
  this.ticket=ticket;return {token:ticket.token,platform:ticket.platform,context:ticket.context,topic:ticket.topic,card:ticket.card,expiresAt:ticket.expiresAt};
 }
 confirm(token:string,epoch:number,platform:unknown,context:unknown,topic:unknown):string|null{
  const t=this.ticket;this.ticket=null;if(!t||t.token!==token||t.epoch!==epoch||t.platform!==platform||t.context!==context||t.topic!==topic||this.now()>=t.expiresAt)return null;
  return assistantGuideCard(t.topic,t.card)?.answer??null;
 }
}
