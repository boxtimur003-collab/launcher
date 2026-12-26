'use strict';
/** Review-only authority for a future server-mediated media/VPN plane.
 * No routes, SDK initialization, existing signaling changes or production factory.
 * No direct peer/legacy client enforcement. The store port is fixture-only. */
const {randomBytes,createHash,timingSafeEqual}=require('node:crypto');
const ACCOUNT_CAPABILITY_LEASE_READY=false;
const ACTIONS=Object.freeze(['voice','camera','screen','vpn']);
const MAX_LEASE_MS=10000;
const deny=()=>Error('account-capability-unavailable');
const requireOk=x=>{if(!x)throw deny();};
const uid=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(x)&&x!=='timor-worker-v1'&&!/^__.*__$/.test(x);
const int=x=>Number.isSafeInteger(x)&&x>0&&x<Number.MAX_SAFE_INTEGER;
const epoch=x=>typeof x==='string'&&/^[a-f0-9]{32}$/.test(x);
const hex=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const newEpoch=()=>randomBytes(16).toString('hex');
const hash=x=>createHash('sha256').update(x).digest('hex');
const equalHash=(a,b)=>hex(a)&&hex(b)&&timingSafeEqual(Buffer.from(a,'hex'),Buffer.from(b,'hex'));
const exact=(x,keys)=>!!x&&typeof x==='object'&&!Array.isArray(x)&&[Object.prototype,null].includes(Object.getPrototypeOf(x))&&Reflect.ownKeys(x).length===keys.length&&keys.every(k=>{const d=Object.getOwnPropertyDescriptor(x,k);return !!d&&d.enumerable&&Object.hasOwn(d,'value');});
const bearer=x=>typeof x==='string'&&x.length<=8192&&/^Bearer [A-Za-z0-9_.-]+$/.test(x);
const operation=x=>ACTIONS.includes(x);
function actor(x,now){requireOk(exact(x,['uid','authTime','sessionGeneration','expiresAt'])&&uid(x.uid)&&int(x.authTime)&&x.authTime*1000<=now&&epoch(x.sessionGeneration)&&int(x.expiresAt)&&x.expiresAt>now);return Object.freeze({...x});}
function sameActor(a,b){return a.uid===b.uid&&a.authTime===b.authTime&&a.sessionGeneration===b.sessionGeneration&&a.expiresAt===b.expiresAt;}
function owner(x,now){requireOk(exact(x,['uid','authTime'])&&uid(x.uid)&&int(x.authTime)&&x.authTime*1000<=now&&now-x.authTime*1000<=300000);return Object.freeze({...x});}
function sameOwner(a,b){return a.uid===b.uid&&a.authTime===b.authTime;}
function record(raw,subject){
 if(raw===null)return null;
 requireOk(exact(raw,['v','subjectUid','revision','updatedAt','capabilities','leases'])&&raw.v===1&&raw.subjectUid===subject&&int(raw.revision)&&int(raw.updatedAt)&&exact(raw.capabilities,ACTIONS)&&exact(raw.leases,ACTIONS));
 for(const a of ACTIONS){const p=raw.capabilities[a],l=raw.leases[a];requireOk(exact(p,['allowed','generation'])&&typeof p.allowed==='boolean'&&epoch(p.generation));
  requireOk(l===null||exact(l,['tokenHash','generation','sessionGeneration','authTime','expiresAt'])&&hex(l.tokenHash)&&epoch(l.generation)&&epoch(l.sessionGeneration)&&int(l.authTime)&&int(l.expiresAt));}
 return structuredClone(raw);
}
function readOwnerFence(f,who,now){return exact(f,['uid','authTime','enabled','expiresAt'])&&f.uid===who.uid&&f.authTime===who.authTime&&f.enabled===true&&int(f.expiresAt)&&f.expiresAt>now&&f.expiresAt<=now+30000;}
function readSessionFence(f,who,now){return exact(f,['uid','authTime','sessionGeneration','enabled','expiresAt'])&&f.uid===who.uid&&f.authTime===who.authTime&&f.sessionGeneration===who.sessionGeneration&&f.enabled===true&&int(f.expiresAt)&&f.expiresAt>now&&f.expiresAt<=who.expiresAt;}
function initial(subject,now){return {v:1,subjectUid:subject,revision:1,updatedAt:now,capabilities:Object.fromEntries(ACTIONS.map(a=>[a,{allowed:false,generation:newEpoch()}])),leases:Object.fromEntries(ACTIONS.map(a=>[a,null]))};}
function createProductionAccountCapabilityAuthority(){throw deny();}
/** `ports.transact(subjectUid,fn)` MUST atomically read/write only the private
 * per-account capability record and read same-store immutable owner & session
 * fences. Callback may retry. The callback returns {next,result}; `next` null
 * means no write. Fixture receipts are not real Firebase/HostVDS proof.
 * Target eligibility and actor checks are narrow exact-user ports, not a UID
 * list. `verifyPinnedActor` comes from owner enrollment; target input alone is
 * never an authority. Production adapters/migration/media plane are absent. */
function createAccountCapabilityFixture({ports,clock=()=>Date.now()}){
 requireOk(ports&&['verifyPinnedActor','verifySelfActor','proveEligibleTarget','transact'].every(k=>typeof ports[k]==='function')&&typeof clock==='function');
 const now=()=>{const v=clock();requireOk(int(v));return v;};
 async function proveOwner(token){requireOk(bearer(token));return owner(await ports.verifyPinnedActor(token),now());}
 async function proveSelf(token){requireOk(bearer(token));return actor(await ports.verifySelfActor(token),now());}
 async function target(subject,who){requireOk(uid(subject)&&subject!==who.uid&&await ports.proveEligibleTarget(subject)===true);}
 const run=async(subject,fn)=>{const r=await ports.transact(subject,fn);requireOk(exact(r,['committed','result'])&&r.committed===true);return r.result;};
 async function setPolicy(token,raw){
  requireOk(exact(raw,['subjectUid','action','allowed','expectedRevision'])&&uid(raw.subjectUid)&&operation(raw.action)&&typeof raw.allowed==='boolean'&&Number.isSafeInteger(raw.expectedRevision)&&raw.expectedRevision>=0);
  const request=Object.freeze({...raw}),first=await proveOwner(token);await target(request.subjectUid,first);const second=await proveOwner(token);requireOk(sameOwner(first,second));
  const changedGeneration=newEpoch(),initialRecord=initial(request.subjectUid,now());let committedRevision;
  const result=await run(request.subjectUid,({record:prior,ownerFence})=>{
   const at=now();requireOk(readOwnerFence(ownerFence,second,at));const p=record(prior,request.subjectUid);requireOk((p?.revision??0)===request.expectedRevision);
   const next=p??structuredClone(initialRecord);if(p){requireOk(int(p.revision+1));next.revision++;}next.updatedAt=at;
   // Only the selected action's epoch/lease changes; other action leases survive.
   next.capabilities[request.action]={allowed:request.allowed,generation:changedGeneration};next.leases[request.action]=null;
   return {next,result:{status:'updated',revision:next.revision,action:request.action,allowed:request.allowed}};
  });
  requireOk(exact(result,['status','revision','action','allowed'])&&result.status==='updated'&&int(result.revision)&&result.action===request.action&&result.allowed===request.allowed);committedRevision=result.revision;
  try{const after=await proveOwner(token);requireOk(sameOwner(second,after));await target(request.subjectUid,after);}
  catch{
   // A concurrent external Auth deletion can occur outside the store txn.
   // Compensate only our exact generation, never overwrite a later mutation.
   // No success receipt on uncertain compensation; not cross-store atomic.
   if(request.allowed){const compensationGeneration=newEpoch();try{await run(request.subjectUid,({record:prior})=>{const p=record(prior,request.subjectUid);if(!p||p.capabilities[request.action].generation!==changedGeneration)return {next:null,result:false};requireOk(int(p.revision+1));p.revision++;p.updatedAt=now();p.capabilities[request.action]={allowed:false,generation:compensationGeneration};p.leases[request.action]=null;return {next:p,result:true};});}catch{/* production no-go until authoritative fences and failure behavior proved */}}
   throw deny();
  }
  return Object.freeze({status:'updated',revision:committedRevision,action:request.action,allowed:request.allowed});
 }
 async function issue(token,raw){
  requireOk(exact(raw,['action'])&&operation(raw.action));const action=raw.action;const who=await proveSelf(token);requireOk(await ports.proveEligibleTarget(who.uid)===true);const again=await proveSelf(token);requireOk(sameActor(who,again));const opaque=randomBytes(32).toString('hex'),tokenHash=hash(opaque);
  const receipt=await run(who.uid,({record:prior,sessionFence})=>{const at=now();requireOk(readSessionFence(sessionFence,again,at));const p=record(prior,who.uid);requireOk(p&&p.capabilities[action].allowed===true);const generation=p.capabilities[action].generation,expiresAt=Math.min(at+MAX_LEASE_MS,again.expiresAt,sessionFence.expiresAt);requireOk(expiresAt>at);p.leases[action]={tokenHash,generation,sessionGeneration:again.sessionGeneration,authTime:again.authTime,expiresAt};return {next:p,result:{generation,expiresAt}};});
  requireOk(exact(receipt,['generation','expiresAt'])&&epoch(receipt.generation)&&int(receipt.expiresAt));const after=await proveSelf(token);requireOk(sameActor(again,after)&&now()<receipt.expiresAt&&await ports.proveEligibleTarget(who.uid)===true);
  const final=await checkLease(after,action,tokenHash);requireOk(final.expiresAt===receipt.expiresAt);
  return Object.freeze({status:'issued',action,lease:opaque,expiresAt:receipt.expiresAt});
 }
 async function checkLease(who,action,tokenHash){
  const r=await run(who.uid,({record:prior,sessionFence})=>{const at=now();requireOk(readSessionFence(sessionFence,who,at));const p=record(prior,who.uid),l=p?.leases[action],c=p?.capabilities[action];requireOk(c?.allowed===true&&l&&l.generation===c.generation&&l.sessionGeneration===who.sessionGeneration&&l.authTime===who.authTime&&l.expiresAt>at&&l.expiresAt<=at+MAX_LEASE_MS&&l.expiresAt<=sessionFence.expiresAt&&equalHash(l.tokenHash,tokenHash));return {next:null,result:{admitted:true,expiresAt:l.expiresAt}};});
  requireOk(exact(r,['admitted','expiresAt'])&&r.admitted===true&&int(r.expiresAt)&&r.expiresAt>now());return Object.freeze({admitted:true,expiresAt:r.expiresAt});
 }
 async function admit(token,raw){
  requireOk(exact(raw,['action','lease'])&&operation(raw.action)&&hex(raw.lease));const action=raw.action,tokenHash=hash(raw.lease);const who=await proveSelf(token);requireOk(await ports.proveEligibleTarget(who.uid)===true);
  const again=await proveSelf(token);requireOk(sameActor(who,again));
  // Final same-store transaction is the admission linearization point; existing
  // transport must recheck this fence before use. No claim of live media stop.
  return checkLease(again,action,tokenHash);
 }

 return Object.freeze({async call(token,raw){try{requireOk(exact(raw,['operation','data']));if(raw.operation==='setPolicy')return await setPolicy(token,raw.data);if(raw.operation==='issue')return await issue(token,raw.data);throw deny();}catch{throw deny();}},async admit(token,raw){try{return await admit(token,raw);}catch{throw deny();}}});
}
module.exports={ACCOUNT_CAPABILITY_LEASE_READY,createProductionAccountCapabilityAuthority,createAccountCapabilityFixture};
