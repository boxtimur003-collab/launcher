/** Dormant control-plane fixture; no worker import, network, or production entry.
 * `OwnedPlane` is the exact prior synthetic admission plane. Its control marker
 * is NOT an RTP packet gate. The injected SFU handles would own RTP in a future
 * deployment; fake-driver tests prove only control sequencing. */
import {Buffer} from 'node:buffer';
import {setTimeout,clearTimeout} from 'node:timers';
export const MEDIASOUP_PRODUCER_CONTROL_READY=false;
export type MediaAction='voice'|'camera'|'screen';
export type Actor=Readonly<{uid:string;sessionGeneration:string}>;
export type Identity=Readonly<Actor&{action:MediaAction}>;
export interface ProducerPort {readonly id:string;readonly kind:'audio'|'video';readonly paused:boolean;readonly closed:boolean;pause():Promise<void>;resume():Promise<void>;close():void;}
export interface ConsumerPort {readonly id:string;readonly producerId:string;readonly paused:boolean;readonly closed:boolean;resume():Promise<void>;close():void;}
export interface SendTransportPort<Rtp>{readonly id:string;readonly closed:boolean;produce(options:{kind:'audio'|'video';rtpParameters:Rtp;paused:true;appData:Identity}):Promise<ProducerPort>;close():void;}
export interface ReceiveTransportPort<Caps>{readonly id:string;readonly closed:boolean;consume(options:{producerId:string;rtpCapabilities:Caps;paused:true}):Promise<ConsumerPort>;close():void;}
export interface Driver<Rtp,Caps>{sendTransport(identity:Identity):Promise<SendTransportPort<Rtp>>;receiveTransport(identity:Actor,producerId:string):Promise<ReceiveTransportPort<Caps>>;canConsume(producerId:string,capabilities:Caps):boolean;confirmClosed?(ids:Readonly<{transportId:string;producerId:string}>):Promise<boolean>;}
interface Plane {open(token:string,raw:{action:MediaAction;lease:string}):Promise<{status:string;streamId:string;action:MediaAction;expiresAt:number}>;forward(token:string,raw:{streamId:string;lease:string;frame:Buffer}):Promise<{status:string;bytes:number}>;setPolicy(token:string,raw:PolicyRequest):Promise<{status:string;revision:number;action:MediaAction;allowed:boolean}>;stopFixture():void;}
interface PolicyRequest {subjectUid:string;action:MediaAction;allowed:boolean;expectedRevision:number;}
interface PlaneFactory { (options:{authority:unknown;verifySelfActor:(token:string)=>Promise<Actor>;verifyPinnedActor:(token:string)=>Promise<{uid:string}>;sinkFactory:(binding:{id:string;subjectUid:string;action:MediaAction})=>{write:(frame:Buffer)=>boolean;close:()=>void};clock:()=>number;}):Plane; }
interface ConsumerRecord<C>{transport:ReceiveTransportPort<C>|null;consumer:ConsumerPort|null;fenced:boolean;}
interface Marker<R,C>{id:string;subjectUid:string;action:MediaAction;identity:Identity|null;closed:boolean;transport:SendTransportPort<R>|null;producer:ProducerPort|null;activation:Promise<void>|null;active:boolean;consumers:Set<ConsumerRecord<C>>;stop:Promise<boolean>|null;}
const CONTROL=Buffer.from('ADMISSION_MARKER_ONLY');
const deny=()=>Error('mediasoup-producer-control-unavailable');
function requireOk(x:unknown):asserts x {if(!x)throw deny();}
const uid=(x:unknown):x is string=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(x)&&x!=='timor-worker-v1'&&!/^__.*__$/.test(x);
const id=(x:unknown):x is string=>typeof x==='string'&&x.length>0&&x.length<=128&&/^[A-Za-z0-9_-]+$/.test(x);
const epoch=(x:unknown):x is string=>typeof x==='string'&&/^[a-f0-9]{32}$/.test(x);
const leaseOk=(x:unknown):x is string=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const action=(x:unknown):x is MediaAction=>x==='voice'||x==='camera'||x==='screen';
const kind=(x:MediaAction)=>x==='voice'?'audio' as const:'video' as const;
const exact=(x:unknown,keys:string[])=>!!x&&typeof x==='object'&&!Array.isArray(x)&&[Object.prototype,null].includes(Object.getPrototypeOf(x))&&Reflect.ownKeys(x).length===keys.length&&keys.every(k=>{const d=Object.getOwnPropertyDescriptor(x,k);return !!d&&d.enumerable&&Object.hasOwn(d,'value');});
const same=(a:Actor,b:Actor)=>a.uid===b.uid&&a.sessionGeneration===b.sessionGeneration;
const onceClose=(x:{closed:boolean;close():void}|null)=>{if(!x)return true;try{if(!x.closed)x.close();return x.closed;}catch{return false;}};
export function createProductionMediasoupProducerControl():never{throw deny();}
export function createMediasoupProducerControlFixture<Rtp,Caps>({makeOwnedPlane,authority,verifySelfActor,verifyPinnedActor,verifySubscriber,driver,validateRtp,validateCapabilities,clock=()=>Date.now(),deadlineMs=250}: {
 makeOwnedPlane:PlaneFactory;authority:unknown;verifySelfActor:(token:string)=>Promise<Actor>;verifyPinnedActor:(token:string)=>Promise<{uid:string}>;verifySubscriber:(token:string,producer:Identity)=>Promise<boolean>;driver:Driver<Rtp,Caps>;
 validateRtp:(raw:unknown,action:MediaAction)=>Rtp;validateCapabilities:(raw:unknown)=>Caps;clock?:()=>number;deadlineMs?:number;
}){
 requireOk(Number.isSafeInteger(deadlineMs)&&deadlineMs>0&&deadlineMs<=1000);
 const markers=new Map<string,Marker<Rtp,Caps>>();const byProducer=new Map<string,Marker<Rtp,Caps>>();const transports=new Set<string>();const quarantined=new Set<string>();let stopped=false;
 const lane=(subjectUid:string,which:MediaAction)=>`${subjectUid}:${which}`;
 function bound<T>(promise:Promise<T>,late?:(v:T)=>void):Promise<T>{
  return new Promise((resolve,reject)=>{let terminal=false;const timer=setTimeout(()=>{terminal=true;reject(deny());},deadlineMs);
   promise.then(v=>{if(terminal){try{late?.(v);}catch{/* late cleanup only */}return;}terminal=true;clearTimeout(timer);resolve(v);},()=>{if(terminal)return;terminal=true;clearTimeout(timer);reject(deny());});
  });
 }
 async function actor(token:string):Promise<Actor>{const a=await verifySelfActor(token);requireOk(a&&uid(a.uid)&&epoch(a.sessionGeneration));return Object.freeze({uid:a.uid,sessionGeneration:a.sessionGeneration});}
 function closeConsumer(c:ConsumerRecord<Caps>){c.fenced=true;const a=onceClose(c.consumer),b=onceClose(c.transport);return a&&b;}
 function fence(m:Marker<Rtp,Caps>):Promise<boolean>{
  m.closed=true;m.active=false;if(m.stop)return m.stop;
  if(m.producer)byProducer.delete(m.producer.id);
  m.stop=(async()=>{
   let confirmed=true;for(const c of m.consumers)if(!closeConsumer(c))confirmed=false;
   // If paused producer creation is unresolved, close exact dedicated transport
   // now. A late returned producer is closed by the create path before resume.
   if(!m.producer){if(!onceClose(m.transport))confirmed=false;if(!confirmed)quarantined.add(lane(m.subjectUid,m.action));return confirmed;}
   const p=m.producer;
   try{if(m.activation)await bound(m.activation);if(!p.closed){await bound(p.pause());requireOk(p.paused);}}
   catch{confirmed=false;}
   if(!onceClose(p))confirmed=false;if(!onceClose(m.transport))confirmed=false;if(!confirmed)quarantined.add(lane(m.subjectUid,m.action));
   return confirmed;
  })();return m.stop;
 }
 const plane=makeOwnedPlane({authority,verifySelfActor,verifyPinnedActor,clock,sinkFactory({id:markerId,subjectUid,action:which}){
  requireOk(!stopped&&markers.size<64&&id(markerId)&&uid(subjectUid)&&action(which)&&!markers.has(markerId));
  const m:Marker<Rtp,Caps>={id:markerId,subjectUid,action:which,identity:null,closed:false,transport:null,producer:null,activation:null,active:false,consumers:new Set(),stop:null};markers.set(markerId,m);
  return {write:frame=>!m.closed&&frame.equals(CONTROL),close:()=>{void fence(m);}};
 }});
 async function check(m:Marker<Rtp,Caps>,token:string,lease:string,who:Actor){
  requireOk(!stopped&&!quarantined.has(lane(m.subjectUid,m.action))&&!m.closed&&m.identity&&same(m.identity,who));const before=await actor(token);requireOk(same(before,who));
  const result=await plane.forward(token,{streamId:m.id,lease,frame:CONTROL});requireOk(result.status==='forwarded');const after=await actor(token);requireOk(same(after,who)&&!m.closed);
 }
 async function publish(token:string,raw:{action:MediaAction;lease:string;rtpParameters:unknown}){
  requireOk(exact(raw,['action','lease','rtpParameters'])&&action(raw.action)&&leaseOk(raw.lease));const which=raw.action,lease=raw.lease,rtp=validateRtp(raw.rtpParameters,which),who=await actor(token);requireOk(!quarantined.has(lane(who.uid,which)));
  const opened=await plane.open(token,{action:which,lease});requireOk(opened.status==='opened'&&opened.action===which&&id(opened.streamId));const m=markers.get(opened.streamId);requireOk(m&&!m.closed&&m.subjectUid===who.uid);m.identity=Object.freeze({...who,action:which});
  try{
   await check(m,token,lease,who);const transport=await bound(driver.sendTransport(m.identity),late=>{onceClose(late);});
   requireOk(!transport.closed&&id(transport.id)&&!transports.has(transport.id));transports.add(transport.id);m.transport=transport;
   requireOk(!m.closed);await check(m,token,lease,who);
   const p=await bound(transport.produce({kind:kind(which),rtpParameters:rtp,paused:true,appData:m.identity}),late=>{onceClose(late);onceClose(transport);});m.producer=p;
   requireOk(!p.closed&&p.paused&&p.kind===kind(which)&&id(p.id)&&!byProducer.has(p.id)&&!m.closed);
   await check(m,token,lease,who);requireOk(!m.closed);
   m.activation=p.resume();await bound(m.activation,()=>{if(m.closed){onceClose(p);onceClose(transport);}});m.activation=null;
   await check(m,token,lease,who);requireOk(!m.closed&&!p.paused&&!p.closed);
   m.active=true;byProducer.set(p.id,m);return Object.freeze({status:'published',producerId:p.id,action:which});
  }catch{await fence(m);if(m.producer)onceClose(m.producer);if(m.transport)onceClose(m.transport);throw deny();}
 }
 async function subscribe(token:string,raw:{producerId:string;rtpCapabilities:unknown}){
  requireOk(exact(raw,['producerId','rtpCapabilities'])&&id(raw.producerId));const producerId=raw.producerId,caps=validateCapabilities(raw.rtpCapabilities),who=await actor(token),m=byProducer.get(producerId);
  requireOk(m&&m.active&&!m.closed&&m.identity&&m.consumers.size<16&&await verifySubscriber(token,m.identity)&&driver.canConsume(producerId,caps));
  const c:ConsumerRecord<Caps>={transport:null,consumer:null,fenced:false};m.consumers.add(c);
  try{const transport=await bound(driver.receiveTransport(who,producerId),late=>{onceClose(late);});requireOk(!transport.closed&&id(transport.id)&&!transports.has(transport.id));transports.add(transport.id);c.transport=transport;requireOk(!m.closed&&!c.fenced);
   const consumer=await bound(transport.consume({producerId,rtpCapabilities:caps,paused:true}),late=>{onceClose(late);onceClose(transport);});c.consumer=consumer;
   requireOk(!consumer.closed&&consumer.paused&&consumer.producerId===producerId&&id(consumer.id)&&!m.closed&&!c.fenced&&same(await actor(token),who)&&await verifySubscriber(token,m.identity));
   await bound(consumer.resume(),()=>{if(c.fenced||m.closed)closeConsumer(c);});requireOk(!m.closed&&!c.fenced&&!consumer.closed&&!consumer.paused&&same(await actor(token),who)&&await verifySubscriber(token,m.identity));
   return Object.freeze({status:'subscribed',consumerId:consumer.id});
  }catch{closeConsumer(c);throw deny();}
 }
 async function policy(token:string,raw:PolicyRequest){
  requireOk(exact(raw,['subjectUid','action','allowed','expectedRevision'])&&uid(raw.subjectUid)&&action(raw.action)&&typeof raw.allowed==='boolean'&&Number.isSafeInteger(raw.expectedRevision)&&raw.expectedRevision>=0);
  const request=Object.freeze({...raw});const r=await plane.setPolicy(token,request);requireOk(r.status==='updated'&&r.action===request.action&&r.allowed===request.allowed);
  // Exact prior plane has closed matching markers synchronously. Await all
  // selected worker-control receipts before reporting success; never claim
  // forwarding stopped solely from JavaScript closed flags.
  const closed=[...markers.values()].filter(m=>m.subjectUid===request.subjectUid&&m.action===request.action&&m.closed);
  const receipts=await Promise.all(closed.map(m=>fence(m)));const key=lane(request.subjectUid,request.action);
  if(receipts.some(x=>x!==true)||quarantined.has(key)){
   // A confirmed new owner regrant is insufficient by itself: require a
   // separate trusted closure receipt for each failed old producer/transport.
   // The fake driver can supply this in QA; real worker proof is not implemented.
   requireOk(request.allowed&&quarantined.has(key)&&typeof driver.confirmClosed==='function');
   for(let i=0;i<closed.length;i++)if(receipts[i]!==true){const m=closed[i];requireOk(m.producer?.closed&&m.transport?.closed&&await bound(driver.confirmClosed({producerId:m.producer.id,transportId:m.transport.id})));}
   quarantined.delete(key);
  }
  for(const m of closed)markers.delete(m.id);
  return Object.freeze({...r,controlReceipt:'fake-driver-ack-only' as const});
 }
 return Object.freeze({async publish(token:string,raw:{action:MediaAction;lease:string;rtpParameters:unknown}){try{return await publish(token,raw);}catch{throw deny();}},async subscribe(token:string,raw:{producerId:string;rtpCapabilities:unknown}){try{return await subscribe(token,raw);}catch{throw deny();}},async setPolicy(token:string,raw:PolicyRequest){try{return await policy(token,raw);}catch{throw deny();}},async stopFixture(){stopped=true;plane.stopFixture();await Promise.all([...markers.values()].map(m=>fence(m)));}});
}
