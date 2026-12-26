/** Compile-only contract. All imports are types, no executable test/worker. */
import type { Worker, WebRtcServer, Router, WebRtcTransport, Producer, Consumer, RtpParameters, RtpCapabilities, DtlsParameters } from 'mediasoup/types';
import type { Device } from 'mediasoup-client';

type Action='voice'|'camera'|'screen';
type ServerOwnedIdentity=Readonly<{subjectUid:string;sessionGeneration:string;action:Action;policyGeneration:string}>;
type Admit=()=>Promise<boolean>;
const kind=(action:Action):'audio'|'video'=>action==='voice'?'audio':'video';

// Type-only proof of the public SFU API. No function is called by this QA.
export async function makeFixturePorts(worker:Worker, router:Router, port:number){
  const listener:WebRtcServer=await worker.createWebRtcServer({listenInfos:[{protocol:'udp',ip:'127.0.0.1',port},{protocol:'tcp',ip:'127.0.0.1',port}]});
  const transport:WebRtcTransport=await router.createWebRtcTransport({webRtcServer:listener,enableUdp:true,enableTcp:true,enableSctp:false});
  await transport.setMaxIncomingBitrate(500_000);
  return {listener,transport};
}
export async function connectOwned(transport:WebRtcTransport,dtlsParameters:DtlsParameters,admit:Admit){
  if(!await admit())throw Error('denied');await transport.connect({dtlsParameters});
  if(!await admit()){transport.close();throw Error('denied');}
}
export async function produceOwned(transport:WebRtcTransport,identity:ServerOwnedIdentity,rtpParameters:RtpParameters,admit:Admit){
  if(!await admit())throw Error('denied');
  const producer:Producer=await transport.produce({kind:kind(identity.action),rtpParameters,paused:true,appData:{...identity}});
  try{if(producer.kind!==kind(identity.action)||!await admit())throw Error('denied');await producer.resume();if(!await admit())throw Error('denied');return producer;}
  catch{producer.close();throw Error('denied');}
}
export async function consumeOwned(router:Router,transport:WebRtcTransport,producer:Producer,rtpCapabilities:RtpCapabilities,admit:Admit){
  if(!await admit()||!router.canConsume({producerId:producer.id,rtpCapabilities}))throw Error('denied');
  const consumer:Consumer=await transport.consume({producerId:producer.id,rtpCapabilities,paused:true});
  try{if(!await admit())throw Error('denied');return consumer;}catch{consumer.close();throw Error('denied');}
}
export async function activateConsumer(consumer:Consumer,admit:Admit){
  if(!await admit())throw Error('denied');await consumer.resume();if(!await admit()){consumer.close();throw Error('denied');}
}
export async function revokeOwned(producer:Producer,consumers:readonly Consumer[],transport:WebRtcTransport){
  // Dedicated transport belongs to this exact account/action. pause() is async;
  // a real worker/receiver proof is still required, not just JS closed flags.
  try{await producer.pause();if(!producer.paused)throw Error('unconfirmed');for(const c of consumers)c.close();producer.close();transport.close();}
  catch{transport.close();throw Error('unconfirmed');}
}
function fixtureOptions(transport:WebRtcTransport){
  // Pinned server v3.40.0 removed deprecated `ip`, pinned client v3.29.2
  // still requires it. Project the exact already-validated loopback address,
  // never infer from a remote hostname or select arbitrary candidates.
  if(!transport.iceCandidates.length||transport.iceCandidates.some(c=>c.address!=='127.0.0.1'||c.type!=='host'))throw Error('non-loopback candidate');
  const iceCandidates=transport.iceCandidates.map(c=>({...c,ip:c.address}));
  return {id:transport.id,iceParameters:transport.iceParameters,iceCandidates,dtlsParameters:transport.dtlsParameters,iceServers:[]};
}
export function fixtureClient(device:Device,sendTransport:WebRtcTransport,receiveTransport:WebRtcTransport){
  if(sendTransport.id===receiveTransport.id)throw Error('transport not distinct');
  const send=device.createSendTransport(fixtureOptions(sendTransport)),receive=device.createRecvTransport(fixtureOptions(receiveTransport));
  return {send,receive};
}
