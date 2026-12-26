'use strict';
/** Source-only server-injected pilot. No public method registration, auth token,
 * database, RTC or client-controlled selection. Production constructor denies. */
const OWNED_MEDIA_PILOT_READY=false;
const MAX=10000,kind=a=>a==='voice'?'audio':a==='camera'||a==='screen'?'video':null;
const id=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(x)&&x!=='timor-worker-v1'&&!/^__.*__$/.test(x);
const epoch=x=>typeof x==='string'&&/^[a-f0-9]{32}$/.test(x);
const time=x=>Number.isSafeInteger(x)&&x>0&&x<Number.MAX_SAFE_INTEGER;
const deny=()=>Error('owned-media-pilot-unavailable');const ok=b=>{if(!b)throw deny();};
const exact=(x,keys)=>!!x&&typeof x==='object'&&[Object.prototype,null].includes(Object.getPrototypeOf(x))&&Reflect.ownKeys(x).length===keys.length&&keys.every(k=>{const d=Object.getOwnPropertyDescriptor(x,k);return !!d&&d.enumerable&&Object.hasOwn(d,'value');});
function createProductionOwnedMediaPilot(){throw deny();}
/** `roomId` is a dedicated server-created namespace, never an old gid/cid. No
 * ordinary route selection used from here: any failure in the pilot is DENY.
 * Trusted fixture transport supplies object identity for authenticated ingress,
 * its negotiated dedicated lane and current authority transaction snapshot.
 * Client labels/SDP never enter the binding record. Physical source NOT proved. */
function createOwnedMediaPilotFixture({roomId,clock}){
 ok(typeof roomId==='string'&&/^fixture-owned-[A-Za-z0-9_-]{1,48}$/.test(roomId)&&typeof clock==='function');
 const active=new Map(),seen=new Set(),seenConnections=new WeakSet(),seenLanes=new WeakSet();let stopped=false,last=0;
 function now(){const at=clock();if(!time(at)||at<last){stop();throw deny();}last=at;ok(!stopped);return at;}
 function stop(){stopped=true;active.clear();seen.clear();}
 function member(conn){const at=now(),m=active.get(conn);ok(m&&m.expiresAt>at);return {m,at};}
 function registerIngress(conn,verified){const at=now();ok(exact(verified,['subjectUid','sessionGeneration','roomId','expiresAt','mode','invited','consented'])&&id(verified.subjectUid)&&epoch(verified.sessionGeneration)&&verified.roomId===roomId&&verified.mode==='owned-pilot'&&verified.invited===true&&verified.consented===true&&time(verified.expiresAt)&&verified.expiresAt>at&&verified.expiresAt<=at+MAX&&conn&&typeof conn==='object'&&!active.has(conn)&&!seenConnections.has(conn)&&!seen.has(verified.subjectUid)&&seen.size<2);seen.add(verified.subjectUid);seenConnections.add(conn);active.set(conn,{subjectUid:verified.subjectUid,sessionGeneration:verified.sessionGeneration,expiresAt:verified.expiresAt,lanes:new Map(),allocated:0});}
 // Called only by trusted transport when it allocates a dedicated lane. No SDP
 // label or caller action field can replace a lane's identity after allocation.
 function registerLane(conn,lane,action,codecKind){const {m}=member(conn);ok(lane&&typeof lane==='object'&&kind(action)===codecKind&&kind(action)&&!m.lanes.has(action)&&!seenLanes.has(lane)&&m.allocated<12);seenLanes.add(lane);m.allocated++;m.lanes.set(action,lane);}
 // Output schema is exact prior authority mediaBinding. The caller must commit
 // and consume inside the *same* trusted transaction as policy/session fence;
 // this helper is not a storage adapter or an independent authorization proof.
 function bindingForTransaction(conn,lane,current){const {m,at}=member(conn);ok(exact(current,['subjectUid','sessionGeneration','roomId','action','policyGeneration','allowed','sessionExpiresAt','policyExpiresAt'])&&current.subjectUid===m.subjectUid&&current.sessionGeneration===m.sessionGeneration&&current.roomId===roomId&&kind(current.action)&&m.lanes.get(current.action)===lane&&epoch(current.policyGeneration)&&current.allowed===true&&time(current.sessionExpiresAt)&&time(current.policyExpiresAt));const expiresAt=Math.min(m.expiresAt,current.sessionExpiresAt,current.policyExpiresAt,at+MAX);ok(expiresAt>at);return Object.freeze({v:1,subjectUid:m.subjectUid,sessionGeneration:m.sessionGeneration,roomId,trackId:current.action,action:current.action,kind:kind(current.action),policyGeneration:current.policyGeneration,provenance:'server-owned-fixture',enabled:true,expiresAt});}
 function fence(conn,action){const {m}=member(conn);ok(kind(action));m.lanes.delete(action);}
 function remove(conn){now();ok(active.has(conn));active.delete(conn);}
 return Object.freeze({registerIngress,registerLane,bindingForTransaction,fence,remove,stop});
}
module.exports={OWNED_MEDIA_PILOT_READY,createProductionOwnedMediaPilot,createOwnedMediaPilotFixture};
