/** Source-only browser transport test adjunct. Never a production endpoint or
 * remote input implementation. The expected broker receipt below is provided
 * by the local runner fixture, not derived from DataChannel peer assertions. */
import {HelpLocalGate,currentHelpAction,currentHelpSnapshot,helpSurfaceAfterAction,sameHelpScope,type HelpScope,type HelpSnapshot,type HelpSemanticAction,type HelpIdentity,type HelpSurfaceState} from '../src/renderer/social/helpConsent';
const role=new URL(location.href).searchParams.get('role');if(role!=='host'&&role!=='helper')throw Error('fixture role');
const scope:HelpScope=Object.freeze({request:'browser-fixture-request',generation:'browser-fixture-generation',hostUid:'host-fixture',hostDevice:'host-browser-device',helperUid:'owner-fixture',helperDevice:'helper-browser-device',target:'launcher-window'});
const identity:HelpIdentity=Object.freeze({uid:role==='host'?scope.hostUid:scope.helperUid,ownerUid:scope.helperUid,device:role==='host'?scope.hostDevice:scope.helperDevice,verified:true});
const gate=new HelpLocalGate(scope);let session:HelpSnapshot={scope,phase:'requested',expiresAt:Date.now()+30_000,hostHeartbeat:Date.now(),helperHeartbeat:Date.now()};
let pc:RTCPeerConnection|null=null,channel:RTCDataChannel|null=null,privateKey:CryptoKey|null=null,peerKey:CryptoKey|null=null,expected:HelpSemanticAction|null=null,lastSequence=0,localEpoch=0,applied=0,rejected=0,surface:HelpSurfaceState={selected:null,marker:null};
const status=document.querySelector<HTMLElement>('#status')!,tiles=document.querySelector<HTMLElement>('#tiles')!,accept=document.querySelector<HTMLButtonElement>('#accept')!,consent=document.querySelector<HTMLButtonElement>('#consent')!,stop=document.querySelector<HTMLButtonElement>('#stop')!;
const exact=(v:unknown,keys:string[])=>!!v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).sort().join(',')===keys.slice().sort().join(',');
const canonical=(x:unknown):string=>{if(x===null||typeof x==='boolean'||typeof x==='string'||Number.isSafeInteger(x))return JSON.stringify(x);if(Array.isArray(x))return '['+x.map(canonical).join(',')+']';if(!x||typeof x!=='object')throw Error('bad packet');const r=x as Record<string,unknown>;return '{'+Object.keys(r).sort().map(k=>JSON.stringify(k)+':'+canonical(r[k])).join(',')+'}';};
const bytes=(s:string)=>new TextEncoder().encode(s);const b64=(b:ArrayBuffer)=>btoa(String.fromCharCode(...new Uint8Array(b)));const unb64=(s:string)=>Uint8Array.from(atob(s),x=>x.charCodeAt(0));
function show(text:string){status.textContent=text;tiles.textContent=surface.selected?'Выбрано: '+surface.selected:surface.marker?'Подсвечено: '+surface.marker:'Нет подсказки';}
function closeLocal(){gate.stop();localEpoch++;expected=null;surface={selected:null,marker:null};show('Помощь завершена локально');}
show('Запрос: доступ не разрешён');accept.hidden=role!=='helper';consent.hidden=true;stop.hidden=role!=='host';
accept.addEventListener('click',()=>{if(role==='helper'&&session.phase==='requested'){session={...session,phase:'helper-accepted'};accept.hidden=true;show('Запрос принят, ждём отдельного согласия');}});
consent.addEventListener('click',()=>{if(role!=='host'||session.phase!=='helper-accepted'||document.visibilityState!=='visible')return;session={...session,phase:'active',expiresAt:Date.now()+10_000,hostHeartbeat:Date.now(),helperHeartbeat:Date.now()};if(gate.acceptBrokerGrant(scope)){localEpoch++;consent.hidden=true;show('Активна только схема окна подсказок · Стоп');}});
stop.addEventListener('click',closeLocal);
document.addEventListener('visibilitychange',()=>{if(document.visibilityState!=='visible'&&role==='host'&&gate.state()==='active')closeLocal();});
setInterval(()=>{if(role==='host'&&gate.state()==='active'&&!currentHelpSnapshot(identity,session,Date.now()))closeLocal();},100);
function sameAction(a:HelpSemanticAction,b:HelpSemanticAction){return canonical(a)===canonical(b);}
async function packet(value:unknown){
 const epoch=localEpoch;try{
  if(role!=='host'||!gate.remoteMayAct(scope)||document.visibilityState!=='visible'||!currentHelpSnapshot(identity,session,Date.now())||typeof value!=='string'||value.length>2048||!peerKey)throw Error('local gate closed');
  const data=JSON.parse(value);if(!exact(data,['domain','action','signature'])||data.domain!=='timor-help-browser-fixture/v1'||typeof data.signature!=='string'||data.signature.length>128||!currentHelpAction(scope,data.action,lastSequence,Date.now()))throw Error('bad packet');
  const action=data.action as HelpSemanticAction;
  if(!expected||!sameAction(expected,action))throw Error('missing exact fixture broker receipt');
  if(!await crypto.subtle.verify({name:'ECDSA',hash:'SHA-256'},peerKey,unb64(data.signature),bytes(canonical([data.domain,action]))))throw Error('invalid signer');
  // Signature verification is asynchronous. A local stop/expiry while it was
  // pending MUST win, and the same expected receipt is consumed exactly once.
  if(epoch!==localEpoch||!gate.remoteMayAct(scope)||document.visibilityState!=='visible'||!currentHelpSnapshot(identity,session,Date.now())||!expected||!sameAction(expected,action)||!currentHelpAction(scope,action,lastSequence,Date.now()))throw Error('late packet');
  lastSequence=action.sequence;expected=null;surface=helpSurfaceAfterAction(action);applied++;show('Активна только схема окна подсказок · Стоп');
 }catch{rejected++;}
}
async function gathered(connection:RTCPeerConnection){if(connection.iceGatheringState==='complete')return;await new Promise<void>((resolve,reject)=>{const timeout=setTimeout(()=>reject(Error('ICE timeout')),10000);const done=()=>{if(connection.iceGatheringState==='complete'){clearTimeout(timeout);connection.removeEventListener('icegatheringstatechange',done);resolve();}};connection.addEventListener('icegatheringstatechange',done);done();});}
function ownChannel(c:RTCDataChannel){channel=c;c.addEventListener('message',e=>void packet(e.data));}
function ensurePc(){if(pc)return pc;pc=new RTCPeerConnection({iceServers:[],iceTransportPolicy:'all'});if(role==='host')pc.ondatachannel=e=>ownChannel(e.channel);else ownChannel(pc.createDataChannel('timor-semantic-help',{ordered:true}));return pc;}
const fixture={
 scope,role,
 async publicKey(){const pair=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},false,['sign','verify']);privateKey=pair.privateKey;return crypto.subtle.exportKey('jwk',pair.publicKey);},
 async trustFixturePeer(jwk:JsonWebKey){peerKey=await crypto.subtle.importKey('jwk',jwk,{name:'ECDSA',namedCurve:'P-256'},false,['verify']);},
 async offer(){const p=ensurePc();await p.setLocalDescription(await p.createOffer());await gathered(p);return p.localDescription!.toJSON();},
 async answer(offer:RTCSessionDescriptionInit){const p=ensurePc();await p.setRemoteDescription(offer);await p.setLocalDescription(await p.createAnswer());await gathered(p);return p.localDescription!.toJSON();},
 async finish(answer:RTCSessionDescriptionInit){await ensurePc().setRemoteDescription(answer);},
 open(){return channel?.readyState==='open';},
 // This is a trusted test runner callback, not a peer-facing command.
 acceptFixtureNotice(){if(role!=='host'||session.phase!=='requested')throw Error('invalid fixture notice');session={...session,phase:'helper-accepted',expiresAt:Date.now()+30_000};consent.hidden=false;show('Владелец принял. Требуется отдельное согласие');},
 activateHelperFixture(){if(role!=='helper'||session.phase!=='helper-accepted')throw Error('invalid fixture phase');session={...session,phase:'active',expiresAt:Date.now()+10_000,hostHeartbeat:Date.now(),helperHeartbeat:Date.now()};},
 expectFixtureBrokerReceipt(action:HelpSemanticAction){if(role!=='host'||!sameHelpScope(scope,action.scope)||!currentHelpAction(scope,action,lastSequence,Date.now()))throw Error('invalid fixture receipt');expected=action;},
 async sendFixtureAction(action:HelpSemanticAction,tamper=false){if(role!=='helper'||!privateKey||channel?.readyState!=='open')throw Error('fixture channel closed');const domain='timor-help-browser-fixture/v1',signature=b64(await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},privateKey,bytes(canonical([domain,action]))));const body=JSON.stringify({domain,action:tamper?{...action,tile:'java'}:action,signature});channel.send(body);return body;},
 resendFixturePacket(body:string){if(role!=='helper'||channel?.readyState!=='open')throw Error('fixture channel closed');channel.send(body);},
 state(){return {phase:session.phase,local:gate.state(),applied,rejected,surface,status:status.textContent};},
 async hostCandidateTypes(){const stats=await ensurePc().getStats();const selected=new Set([...stats.values()].filter(x=>x.type==='transport'&&x.selectedCandidatePairId).map(x=>x.selectedCandidatePairId));const pairs=[...stats.values()].filter(x=>x.type==='candidate-pair'&&x.state==='succeeded'&&(selected.has(x.id)||!selected.size&&x.nominated));return pairs.map(x=>[stats.get(x.localCandidateId)?.candidateType,stats.get(x.remoteCandidateId)?.candidateType]);},
 close(){closeLocal();channel?.close();pc?.close();}
};
Object.assign(window,{fixture});
