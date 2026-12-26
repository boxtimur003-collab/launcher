'use strict';
/** Bounded concurrent request rendezvous. No token field, persistence, cache or
 * peer token exchange: proof closures reference their own active request only.
 * Demo only; does not replace existing production broker or authority. */
const {performance:monotonic}=require('node:perf_hooks');
const DUAL_SELF_RENDEZVOUS_READY=false;
const WAIT_MS=900,MAX_PENDING=16,MAX_RETIRED=128;
const denied=()=>Error('Dual self rendezvous denied');
function abortable(value,signal){if(signal.aborted)return Promise.reject(denied());return new Promise((resolve,reject)=>{const abort=()=>reject(denied());signal.addEventListener('abort',abort,{once:true});Promise.resolve(value).then(resolve,reject).finally(()=>signal.removeEventListener('abort',abort));});}
const fields=['request','generation','hostUid','hostDevice','helperUid','helperDevice','target'];
const valid=s=>s&&Object.keys(s).sort().join(',')===fields.slice().sort().join(',')&&fields.every(k=>typeof s[k]==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(s[k]))&&s.target==='launcher-window'&&s.hostUid!==s.helperUid;
const same=(a,b)=>valid(a)&&valid(b)&&fields.every(k=>a[k]===b[k]);
const key=s=>s.request+':'+s.generation;
function createDemoRendezvous({project,readCurrent,commit,retire}){
 if(project!=='demo-own-guidance-dual-self'||process.env.FIREBASE_AUTH_EMULATOR_HOST!=='127.0.0.1:9199'||[readCurrent,commit,retire].some(x=>typeof x!=='function'))throw denied();
 const pending=new Map(),retired=new Set();let exhausted=false;
 const markRetired=k=>{if(!retired.has(k)&&retired.size>=MAX_RETIRED)exhausted=true;else retired.add(k);};
 const current=async(scope)=>{const s=await readCurrent(scope);if(!s||s.phase!=='active'||!same(scope,s.scope))throw denied();return s;};
 function cleanup(entry){if(pending.get(entry.key)===entry)pending.delete(entry.key);clearTimeout(entry.timer);entry.ownerSignal?.removeEventListener('abort',entry.cancel);entry.hostSignal?.removeEventListener('abort',entry.cancel);entry.owner=null;entry.host=null;}
 function finish(entry,err,result){if(entry.done)return;entry.done=true;const owner=entry.owner,host=entry.host;cleanup(entry);entry.controller.abort();if(err){owner?.reject(err);host?.reject(err);}else{owner?.resolve(result.owner);host?.resolve(result.host);}}
 async function cancel(entry){if(entry.done)return;markRetired(entry.key);finish(entry,denied());try{await retire(entry.scope);}catch{/* caller retired locally, no receipt or future hint */}}
 async function pair(entry){
  // Single claim before any await. The timeout remains armed through commit.
  if(entry.running||entry.done||!entry.owner||!entry.host)return;entry.running=true;const a=entry.owner,b=entry.host,signal=entry.controller.signal;
  const assertCurrent=()=>{if(entry.done||signal.aborted||monotonic.now()>=entry.deadline||retired.has(entry.key)||exhausted)throw denied();};
  const verifyBoth=async()=>{assertCurrent();const [owner,host]=await abortable(Promise.all([a.verify(signal),b.verify(signal)]),signal);assertCurrent();if(!owner?.verified||!host?.verified||owner.role!=='helper'||host.role!=='host'||owner.uid!==entry.scope.helperUid||host.uid!==entry.scope.hostUid)throw denied();return {owner,host};};
  try{await abortable(current(entry.scope),signal);const first=await verifyBoth();assertCurrent();const result=await abortable(commit({scope:entry.scope,owner:a,host:b,first,verifyBoth,assertCurrent,signal}),signal);assertCurrent();await abortable(current(entry.scope),signal);assertCurrent();finish(entry,null,result);}catch{await cancel(entry);}
 }
 function offer({scope,device,verify,execute,signal}){
  if(!valid(scope)||device!==scope.helperDevice||typeof verify!=='function'||typeof execute!=='function'||signal?.aborted||pending.has(key(scope))||retired.has(key(scope))||exhausted||pending.size>=MAX_PENDING)return Promise.reject(denied());
  return new Promise((resolve,reject)=>{const k=key(scope),entry={key:k,scope:Object.freeze({...scope}),controller:new AbortController(),deadline:monotonic.now()+WAIT_MS,owner:{verify,execute,resolve,reject},host:null,ownerSignal:signal,hostSignal:null,done:false,running:false,timer:null,cancel:null};entry.cancel=()=>{void cancel(entry);};entry.timer=setTimeout(entry.cancel,WAIT_MS);pending.set(k,entry);signal?.addEventListener('abort',entry.cancel,{once:true});});
 }
 function join({scope,device,verify,execute,signal}){
  const entry=valid(scope)&&pending.get(key(scope));if(!entry||entry.done||entry.host||!same(scope,entry.scope)||device!==scope.hostDevice||typeof verify!=='function'||typeof execute!=='function'||signal?.aborted)return Promise.reject(denied());
  return new Promise((resolve,reject)=>{entry.host={verify,execute,resolve,reject};entry.hostSignal=signal;signal?.addEventListener('abort',entry.cancel,{once:true});void pair(entry);});
 }
 return Object.freeze({offer,join,waiting:scope=>valid(scope)&&pending.has(key(scope)),async stop(scope){if(!valid(scope))return;const entry=pending.get(key(scope));markRetired(key(scope));if(entry)await cancel(entry);else await retire(scope);},pendingCount:()=>pending.size});
}
function createProductionRendezvous(){if(!DUAL_SELF_RENDEZVOUS_READY)throw denied();throw denied();}
module.exports={DUAL_SELF_RENDEZVOUS_READY,WAIT_MS,MAX_PENDING,MAX_RETIRED,createDemoRendezvous,createProductionRendezvous};
