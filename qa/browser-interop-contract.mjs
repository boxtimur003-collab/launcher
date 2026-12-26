/** Source-only interop contract. Never starts Chromium, RTCPeerConnection,
 * HTTP/UDP listeners or network. A JS SDP filter is NOT browser ICE egress
 * containment. Production and runtime factories deliberately reject. */
export const BROWSER_INTEROP_RUNTIME_READY=false;
const LOOP='127.0.0.1', MAX_SDP=64*1024;
const deny=()=>Error('browser-interop-contract-unavailable');
const requireOk=x=>{if(!x)throw deny();};
const port=x=>Number.isSafeInteger(x)&&x>0&&x<=65535;
const integer=x=>Number.isSafeInteger(x)&&x>=0;
const token=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(x);
const exact=(x,keys)=>!!x&&typeof x==='object'&&!Array.isArray(x)&&[Object.prototype,null].includes(Object.getPrototypeOf(x))&&Reflect.ownKeys(x).length===keys.length&&keys.every(k=>{const d=Object.getOwnPropertyDescriptor(x,k);return !!d&&d.enumerable&&Object.hasOwn(d,'value');});
const role=x=>x==='publisher'||x==='receiver';
const plainRecord=x=>!!x&&typeof x==='object'&&!Array.isArray(x)&&[Object.prototype,null].includes(Object.getPrototypeOf(x))&&Reflect.ownKeys(x).every(k=>{const d=Object.getOwnPropertyDescriptor(x,k);return typeof k==='string'&&!!d&&d.enumerable&&Object.hasOwn(d,'value');});
/** future trusted environment must provide/verify exact browser binding;
 * these functions do not discover or prebind a browser socket. */
export function assertLoopbackSDP(sdp,expectedPort,expectedDirection){
 requireOk(typeof sdp==='string'&&sdp.length>0&&sdp.length<=MAX_SDP&&port(expectedPort)&&['sendonly','recvonly','sendrecv'].includes(expectedDirection));
 // Reject NUL/control chars, odd lines, candidate smuggling and unsupported media.
 // eslint-disable-next-line no-control-regex
 requireOk(!/[\x00-\x09\x0b\x0c\x0e-\x1f\x7f]/.test(sdp)&&!sdp.replace(/\r\n/g,'\n').includes('\r'));
 const lines=sdp.replace(/\r\n/g,'\n').split('\n').filter(Boolean);
 requireOk(lines.length>0&&lines.length<=1024&&lines.every(l=>l.length<=2048&&/^[a-z]=[^\r\n]*$/.test(l)&&l===l.trim()));
 requireOk(lines[0]==='v=0'&&lines.filter(l=>l.startsWith('v=')).length===1&&lines.filter(l=>l.startsWith('o=')).length===1&&lines.filter(l=>l.startsWith('s=')).length===1&&lines.filter(l=>l.startsWith('t=')).length===1);
 const allowedAttrs=new Set(['group','msid-semantic','ice-ufrag','ice-pwd','ice-options','fingerprint','setup','mid','extmap','rtcp','rtcp-mux','rtcp-rsize','sendonly','recvonly','sendrecv','rtpmap','fmtp','rtcp-fb','ssrc','ssrc-group','msid','candidate','end-of-candidates','extmap-allow-mixed','ice-lite','rid','simulcast']);
 let media=null,bundle=null,candidates=0,ended=0;const kinds=new Set(),mids=new Set(),sections=[];
 for(const line of lines){
  requireOk(/^[vostcma]=/.test(line));if(line.startsWith('a='))requireOk(allowedAttrs.has(line.slice(2).split(':',1)[0].split(' ',1)[0]));
  if(line.startsWith('m=')){
   const f=line.slice(2).split(' ');requireOk(f.length>=4&&['audio','video'].includes(f[0])&&!kinds.has(f[0])&&/^\d+$/.test(f[1])&&[9,expectedPort].includes(Number(f[1]))&&f[2]==='UDP/TLS/RTP/SAVPF'&&f.slice(3).every(x=>/^\d{1,3}$/.test(x)&&Number(x)<=127));
   kinds.add(f[0]);media={kind:f[0],mid:null,rtcpMux:false,direction:null,ended:false,candidates:0};sections.push(media);
  }else if(line.startsWith('a=group:BUNDLE ')){
   requireOk(bundle===null);bundle=line.slice('a=group:BUNDLE '.length).split(' ');requireOk(bundle.length===2&&bundle.every(token)&&new Set(bundle).size===2);
  }else if(line.startsWith('a=group:'))throw deny();
  else if(line.startsWith('a=mid:')){
   const mid=line.slice(6);requireOk(media&&media.mid===null&&token(mid)&&!mids.has(mid));mids.add(mid);media.mid=mid;
  }else if(line==='a=rtcp-mux'){
   requireOk(media&&!media.rtcpMux);media.rtcpMux=true;
  }else if(['a=sendonly','a=recvonly','a=sendrecv','a=inactive'].includes(line)){
   requireOk(media&&media.direction===null&&line.slice(2)===expectedDirection);media.direction=line.slice(2);
  }else if(line.startsWith('a=candidate:')){
   requireOk(media&&!media.ended);const f=line.slice('a=candidate:'.length).split(' ');
   requireOk(f.length>=8&&f.length<=20&&f.length%2===0&&token(f[0])&&f[1]==='1'&&f[2].toLowerCase()==='udp'&&/^\d{1,10}$/.test(f[3])&&Number(f[3])<=4294967295&&f[4]===LOOP&&f[5]===String(expectedPort)&&f[6]==='typ'&&f[7]==='host');
   // Only harmless known extensions. No raddr/rport, tcptype, hostname,
   // remote candidate, relay/srflx, or arbitrary unknown fields.
   const seen=new Set();for(let i=8;i<f.length;i+=2){const [k,v]=[f[i],f[i+1]];requireOk(!seen.has(k)&&(['generation','network-id','network-cost'].includes(k)?/^\d{1,10}$/.test(v):k==='ufrag'&&token(v)));seen.add(k);}
   media.candidates++;candidates++;
  }else if(line==='a=end-of-candidates'){
   requireOk(media&&!media.ended);media.ended=true;ended++;
  }else if(line.startsWith('a=remote-candidates:')||line.startsWith('a=ice-mismatch')||line.startsWith('a=ice-pacing:')||line.startsWith('a=sctp-port:')||line.startsWith('a=sctpmap:'))throw deny();
  else if(line.startsWith('c='))requireOk(line==='c=IN IP4 0.0.0.0'||line==='c=IN IP4 127.0.0.1');
  else if(line.startsWith('o=')){const f=line.slice(2).split(' ');requireOk(f.length===6&&f[3]==='IN'&&f[4]==='IP4'&&(f[5]===LOOP||f[5]==='0.0.0.0'));}
  else if(line.startsWith('a=rtcp:')){
   const f=line.slice(7).split(' ');requireOk((f.length===1||f.length===4)&&/^\d+$/.test(f[0])&&[9,expectedPort].includes(Number(f[0]))&&(f.length===1||f[1]==='IN'&&f[2]==='IP4'&&(f[3]===LOOP||f[3]==='0.0.0.0')));
  }
 }
 requireOk(sections.length===2&&kinds.has('audio')&&kinds.has('video')&&bundle&&bundle.every(x=>mids.has(x))&&sections.every(s=>s.mid&&s.rtcpMux&&s.direction===expectedDirection)&&candidates>=1&&ended>=1);
 // With max-bundle, candidates may be present only on the bundle master.
 const master=sections.find(s=>s.mid===bundle[0]);requireOk(master?.candidates>0&&master.ended);
 return Object.freeze({status:'source-validated',candidateCount:candidates});
}
export function validateSignalingEnvelope(raw,{fixtureId,expectedRole,expectedPort,expectedType,expectedDirection}){
 requireOk(token(fixtureId)&&role(expectedRole)&&['offer','answer'].includes(expectedType)&&exact(raw,['fixtureId','role','type','sdp'])&&raw.fixtureId===fixtureId&&raw.role===expectedRole&&raw.type===expectedType);
 return assertLoopbackSDP(raw.sdp,expectedPort,expectedDirection);
}
// RTCConfiguration has no bind-address or exact destination guard. Never
// treat this usual no-STUN/TURN configuration as proof of browser isolation.
export function proposedRTCConfiguration(){return Object.freeze({iceServers:Object.freeze([]),iceTransportPolicy:'all',bundlePolicy:'max-bundle',rtcpMuxPolicy:'require'});}
export function validateSelectedPair(report,{localPort,remotePort}){
 requireOk(Array.isArray(report)&&report.length>0&&report.length<=256&&port(localPort)&&port(remotePort)&&localPort!==remotePort);
 const byId=new Map();for(const r of report){requireOk(plainRecord(r)&&token(r.id)&&!byId.has(r.id));byId.set(r.id,r);}
 const active=report.filter(r=>r.type==='transport'&&typeof r.selectedCandidatePairId==='string');requireOk(active.length===1);
 const p=byId.get(active[0].selectedCandidatePairId);requireOk(p?.type==='candidate-pair'&&p.state==='succeeded'&&p.nominated===true);
 const local=byId.get(p.localCandidateId),remote=byId.get(p.remoteCandidateId);
 requireOk(local?.type==='local-candidate'&&remote?.type==='remote-candidate');
 for(const [c,expected] of [[local,localPort],[remote,remotePort]])requireOk(c.address===LOOP&&c.port===expected&&c.protocol==='udp'&&c.candidateType==='host');
 requireOk(integer(p.bytesSent)&&integer(p.bytesReceived)&&p.bytesSent>0&&p.bytesReceived>0);
 return Object.freeze({selectedLoopbackPair:true,bytesSent:p.bytesSent,bytesReceived:p.bytesReceived});
}
export function inboundSnapshot(report,{voiceMid,cameraMid}){
 requireOk(Array.isArray(report)&&report.length<=256&&report.every(plainRecord)&&token(voiceMid)&&token(cameraMid)&&voiceMid!==cameraMid);
 const inbound=report.filter(r=>r?.type==='inbound-rtp'&&(r.kind==='audio'||r.kind==='video'));
 const voice=inbound.filter(r=>r.kind==='audio'&&r.mid===voiceMid),camera=inbound.filter(r=>r.kind==='video'&&r.mid===cameraMid);
 requireOk(inbound.length===2&&voice.length===1&&camera.length===1&&integer(voice[0].packetsReceived)&&integer(camera[0].packetsReceived)&&integer(voice[0].totalSamplesReceived)&&integer(camera[0].framesDecoded));
 return Object.freeze({voicePackets:voice[0].packetsReceived,cameraPackets:camera[0].packetsReceived,voiceSamples:voice[0].totalSamplesReceived,cameraFrames:camera[0].framesDecoded});
}
export function verifyForwardingCounters(raw){
 requireOk(exact(raw,['before','afterRevoke','afterStop','ingress']));const {before,afterRevoke,afterStop,ingress}=raw;
 const keys=['voicePackets','cameraPackets','voiceSamples','cameraFrames'];
 for(const r of [before,afterRevoke,afterStop])requireOk(exact(r,keys)&&keys.every(k=>integer(r[k])));
 requireOk(exact(ingress,['cameraBefore','cameraAfterRevoke','cameraAfterStop','voiceBeforeStop','voiceAfterStop'])&&Object.values(ingress).every(integer));
 requireOk(keys.every(k=>before[k]>0)&&afterRevoke.voicePackets>before.voicePackets&&afterRevoke.voiceSamples>before.voiceSamples&&afterRevoke.cameraPackets===before.cameraPackets&&afterRevoke.cameraFrames===before.cameraFrames&&keys.every(k=>afterStop[k]===afterRevoke[k])&&ingress.cameraAfterRevoke>ingress.cameraBefore&&ingress.cameraAfterStop>ingress.cameraAfterRevoke&&ingress.voiceAfterStop>ingress.voiceBeforeStop);
 return Object.freeze({status:'counter-fixture-consistent'});
}
export function createBrowserInteropRuntime(){throw deny();}
