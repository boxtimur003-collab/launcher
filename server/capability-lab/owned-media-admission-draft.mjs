/** Review-only single-process owned forwarding plane. Not the existing cinema
 * HTTP server, not a WebRTC SFU, no native camera/screen control, no routes.
 * Do not activate: cross-process fencing, media provenance and trusted auth/DB
 * adapters are absent. Fixture sink sends only synthetic bytes. */
import {randomBytes} from 'node:crypto';
import {Buffer} from 'node:buffer';
import {setTimeout,clearTimeout} from 'node:timers';
const OWNED_MEDIA_ADMISSION_READY=false;
const ACTIONS=Object.freeze(['voice','camera','screen']);
const MAX_STREAMS=32,MAX_LANES=96,MAX_QUEUE=8,MAX_FRAME=16384;
const deny=()=>Error('owned-media-admission-unavailable');
const requireOk=x=>{if(!x)throw deny();};
const uid=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(x)&&x!=='timor-worker-v1'&&!/^__.*__$/.test(x);
const epoch=x=>typeof x==='string'&&/^[a-f0-9]{32}$/.test(x);
const hex=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const exact=(x,keys)=>!!x&&typeof x==='object'&&!Array.isArray(x)&&[Object.prototype,null].includes(Object.getPrototypeOf(x))&&Reflect.ownKeys(x).length===keys.length&&keys.every(k=>{const d=Object.getOwnPropertyDescriptor(x,k);return !!d&&d.enumerable&&Object.hasOwn(d,'value');});
const action=x=>ACTIONS.includes(x);
const auth=x=>typeof x==='string'&&x.length<=8192&&/^Bearer [A-Za-z0-9_.-]+$/.test(x);
function createProductionOwnedMediaAdmission(){throw deny();}
/** `authority` is the actual dormant capability authority. All policy writes
 * and all forwarding in this single process must go through this adapter.
 * `sinkFactory` is trusted server-owned, never from a client or a public route;
 * open/write/close must be synchronous and bounded, with no deferred sends.
 * Future transport must offer a stronger owned-send/epoch fence, no buffering
 * past revocation, and cross-process invalidation. */
function createOwnedMediaAdmissionFixture({authority,verifySelfActor,verifyPinnedActor,sinkFactory,clock=()=>Date.now()}){
 requireOk(authority&&typeof authority.call==='function'&&typeof authority.admit==='function'&&typeof verifySelfActor==='function'&&typeof verifyPinnedActor==='function'&&typeof sinkFactory==='function');
 const streams=new Map(),lanes=new Map();let stopped=false;
 function now(){const v=clock();requireOk(Number.isSafeInteger(v)&&v>0);return v;}
 async function self(token){requireOk(auth(token));const a=await verifySelfActor(token);requireOk(a&&uid(a.uid)&&epoch(a.sessionGeneration));return Object.freeze({uid:a.uid,sessionGeneration:a.sessionGeneration});}
 function same(a,b){return a.uid===b.uid&&a.sessionGeneration===b.sessionGeneration;}
 function laneKey(subject,which){requireOk(uid(subject)&&action(which));return `${subject}:${which}`;}
 function serialize(key,fn){
  requireOk(!stopped);let lane=lanes.get(key);if(!lane){requireOk(lanes.size<MAX_LANES);lane={tail:Promise.resolve(),pending:0};lanes.set(key,lane);}
  requireOk(lane.pending<MAX_QUEUE);lane.pending++;
  const task=lane.tail.then(()=>{requireOk(!stopped);return fn();});
  lane.tail=task.catch(()=>{});
  return task.finally(()=>{lane.pending--;if(lane.pending===0&&lanes.get(key)===lane)lanes.delete(key);});
 }
 function closeStream(s){if(s.closed)return;s.closed=true;clearTimeout(s.timer);streams.delete(s.id);try{s.sink.close();}catch{/* owned sink closed/failed; never forward again */}}
 function arm(s,expiresAt){const remaining=expiresAt-now();requireOk(Number.isSafeInteger(remaining)&&remaining>0&&remaining<=10000);clearTimeout(s.timer);s.expiresAt=expiresAt;s.timer=setTimeout(()=>closeStream(s),remaining);s.timer.unref?.();}
 async function admission(token,which,lease){const r=await authority.admit(token,{action:which,lease});requireOk(exact(r,['admitted','expiresAt'])&&r.admitted===true&&Number.isSafeInteger(r.expiresAt)&&r.expiresAt>now()&&r.expiresAt<=now()+10000);return r;}
 async function open(token,raw){
  requireOk(exact(raw,['action','lease'])&&action(raw.action)&&hex(raw.lease));const which=raw.action,lease=raw.lease,first=await self(token),key=laneKey(first.uid,which);
  return serialize(key,async()=>{const who=await self(token);requireOk(same(first,who));const r=await admission(token,which,lease),after=await self(token);requireOk(same(who,after)&&!stopped&&streams.size<MAX_STREAMS&&r.expiresAt>now());
   const id=randomBytes(16).toString('hex'),sink=sinkFactory(Object.freeze({id,subjectUid:who.uid,action:which}));requireOk(sink&&typeof sink.write==='function'&&typeof sink.close==='function');
   const s={id,subjectUid:who.uid,sessionGeneration:who.sessionGeneration,action:which,sink,closed:false,timer:null,expiresAt:r.expiresAt};streams.set(id,s);
   try{arm(s,r.expiresAt);}catch{closeStream(s);throw deny();}return Object.freeze({status:'opened',streamId:id,action:which,expiresAt:r.expiresAt});
  });
 }
 async function forward(token,raw){
  requireOk(exact(raw,['streamId','lease','frame'])&&epoch(raw.streamId)&&hex(raw.lease)&&Buffer.isBuffer(raw.frame)&&raw.frame.length>0&&raw.frame.length<=MAX_FRAME);const id=raw.streamId,lease=raw.lease,frame=Buffer.from(raw.frame);const first=await self(token),s=streams.get(id);requireOk(s&&!s.closed&&s.subjectUid===first.uid&&s.sessionGeneration===first.sessionGeneration);
  return serialize(laneKey(first.uid,s.action),async()=>{
   requireOk(!s.closed&&streams.get(id)===s&&s.expiresAt>now());const who=await self(token);requireOk(same(first,who)&&s.sessionGeneration===who.sessionGeneration);
   try{const r=await admission(token,s.action,lease),after=await self(token);requireOk(same(who,after)&&!stopped&&!s.closed&&streams.get(id)===s&&r.expiresAt>now());arm(s,r.expiresAt);
    // Same process, same per-action lane as policy updates; no await between
    // final admitted/reauthenticated state and this trusted synchronous synthetic sink write.
    requireOk(s.sink.write(frame)===true);return Object.freeze({status:'forwarded',bytes:frame.length});
   }catch{closeStream(s);throw deny();}
  });
 }
 async function setPolicy(token,raw){
  requireOk(auth(token)&&exact(raw,['subjectUid','action','allowed','expectedRevision'])&&uid(raw.subjectUid)&&action(raw.action)&&typeof raw.allowed==='boolean'&&Number.isSafeInteger(raw.expectedRevision)&&raw.expectedRevision>=0);
  const request=Object.freeze({...raw}),owner=await verifyPinnedActor(token);requireOk(owner&&uid(owner.uid)&&owner.uid!==request.subjectUid);
  return serialize(laneKey(request.subjectUid,request.action),async()=>{
   const result=await authority.call(token,{operation:'setPolicy',data:request});requireOk(exact(result,['status','revision','action','allowed'])&&result.status==='updated'&&result.action===request.action&&result.allowed===request.allowed);
   // Every confirmed update makes this action's previous leases stale, even
   // a regrant. Stop exactly its owned streams, other lanes remain untouched.
   for(const s of streams.values())if(s.subjectUid===request.subjectUid&&s.action===request.action)closeStream(s);
   return result;
  });
 }
 return Object.freeze({async open(token,raw){try{return await open(token,raw);}catch{throw deny();}},async forward(token,raw){try{return await forward(token,raw);}catch{throw deny();}},async setPolicy(token,raw){try{return await setPolicy(token,raw);}catch{throw deny();}},stopFixture(){stopped=true;for(const s of streams.values())closeStream(s);}});
}
export {OWNED_MEDIA_ADMISSION_READY,createProductionOwnedMediaAdmission,createOwnedMediaAdmissionFixture};
