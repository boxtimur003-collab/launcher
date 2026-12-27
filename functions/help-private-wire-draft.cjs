'use strict';
// Dedicated synthetic two-device versioned wire. No real endpoint, fallback,
// caller-selected peer, token persistence, chat write or system control.
const {createDemoPrivatePairService}=require('./help-private-pair-service-draft.cjs');
const PRIVATE_HELP_WIRE_READY=false;
const deny=()=>Error('Private help wire unavailable');
const exact=(x,k)=>!!x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).sort().join(',')===k.slice().sort().join(',');
const same=(a,b)=>a&&b&&['request','generation','hostUid','hostDevice','helperUid','helperDevice','target'].every(k=>a[k]===b[k]);
function createDemoPrivateWire({project,store,verifySelf,syntheticHostUid,clock=()=>Date.now()}){
 if(project!=='demo-own-guidance-dual-self'||process.env.FIREBASE_AUTH_EMULATOR_HOST!=='127.0.0.1:9199'||typeof verifySelf!=='function'||typeof syntheticHostUid!=='string'||!/^wire-host-[0-9]+$/.test(syntheticHostUid))throw deny();
 const pin=store.snapshot().result.pin;if(!pin||!/^wire-owner-[0-9]+$/.test(pin.ownerUid)||pin.ownerUid===syntheticHostUid)throw deny();
 const candidate={request:'prospective',generation:'prospective',hostUid:syntheticHostUid,hostDevice:'prospective-host',helperUid:pin.ownerUid,helperDevice:'prospective-helper',target:'launcher-window'};
 const rev=()=>store.snapshot().revision;
 const scopeNow=()=>store.snapshot().result.session?.scope??candidate;
 const pair=createDemoPrivatePairService({project,store,verifySelf,clock});
 let pending=null;
 function actor(p){
  if(!p||p.verified!==true||!Number.isSafeInteger(p.exp)||p.exp*1000<=clock()||p.role==='helper'&&p.uid!==pin.ownerUid||p.role==='host'&&p.uid!==syntheticHostUid||!['helper','host'].includes(p.role))throw deny();
  return {verified:true,uid:p.uid,role:p.role,authTime:p.authTime,googleSubjectSha256:p.role==='helper'?pin.googleSubjectSha256:null};
 }
 function finish(entry,err,result){
  if(entry.done)return;entry.done=true;if(pending===entry)pending=null;clearTimeout(entry.timer);entry.controller.abort();entry.signal?.removeEventListener('abort',entry.cancel);entry.peerSignal?.removeEventListener('abort',entry.cancel);
  if(err){entry.reject(err);entry.peerReject?.(err);}else{entry.resolve(result.own);entry.peerResolve?.(result.peer);}
 }
 function cancel(entry){
  if(entry.done)return;
  // Retire only exact existing or just-created scope. Never synthetic candidate.
  const s=entry.committedScope??(entry.stage==='request'?null:entry.scope);
  if(s)try{store.retire(s);}catch{/* terminal local cancellation, no receipt */}
  finish(entry,deny());
 }
 async function setup(entry,other){
  const assertCurrent=()=>{if(entry.done||entry.controller.signal.aborted||performance.now()>=entry.deadline)throw deny();};
  const verified=async(scope)=>{assertCurrent();const [a,b]=await Promise.all([entry.verify(scope,entry.controller.signal),other.verify(scope,entry.controller.signal)]);assertCurrent();return [actor(a),actor(b)];};
  try{
   const [a,b]=await verified(entry.scope);assertCurrent();
   const out=store.setupPair(rev(),entry.stage,a,entry.data,b,other.data).result;
   entry.committedScope=out.own.scope;
   await verified(out.own.scope);assertCurrent();
   const live=store.readCurrent(out.own.scope);if(!live||live.phase!==out.own.phase)throw deny();
   finish(entry,null,out);
  }catch{cancel(entry);}
 }
 function offer(stage,scope,data,proof,verify,signal){
  if(pending||signal?.aborted)throw deny();store.preflightSetup(stage,actor(proof),data);
  return new Promise((resolve,reject)=>{
   const e={stage,scope,data,role:proof.role,verify,signal,resolve,reject,deadline:performance.now()+900,controller:new AbortController(),done:false,peerResolve:null,peerReject:null,peerSignal:null,committedScope:null,cancel:null,timer:null};
   e.cancel=()=>cancel(e);e.timer=setTimeout(e.cancel,900);pending=e;signal?.addEventListener('abort',e.cancel,{once:true});
  });
 }
 function join(entry,scope,data,proof,verify,signal){
  if(entry.done||entry.peerResolve||entry.role===proof.role||!same(scope,entry.scope)||signal?.aborted)throw deny();store.preflightSetup('current',actor(proof),data);
  return new Promise((resolve,reject)=>{entry.peerResolve=resolve;entry.peerReject=reject;entry.peerSignal=signal;signal?.addEventListener('abort',entry.cancel,{once:true});void setup(entry,{data,verify});});
 }
 async function call(token,envelope,signal){
  try{
   if(!exact(envelope,['protocol','data'])||envelope.protocol!=='private-ledger-v1'||!envelope.data||typeof envelope.data!=='object'||Array.isArray(envelope.data)||Buffer.byteLength(JSON.stringify(envelope))>4096||signal?.aborted)throw deny();
   const data=structuredClone(envelope.data),scope=scopeNow(),verify=(s,sg)=>verifySelf(token,s,sg);
   const proof=await verify(scope,AbortSignal.any([signal??new AbortController().signal,AbortSignal.timeout(300)])),a=actor(proof);
   if(data.action==='issueDevice'){
    if(!exact(data,['action','publicKey']))throw deny();return store.issueChallenge(rev(),'device',a,data.publicKey).result;
   }
   if(data.action==='registerDevice'){
    if(!exact(data,['action','challenge','nonce','signature']))throw deny();
    const {challenge,nonce,signature}=data,result=store.consumeChallenge(rev(),'device',a,{challenge,nonce,signature}).result;
    return {...result,ownerUid:pin.ownerUid};
   }
   if(data.action!=='command')throw deny();
   if(['request','accept','consent'].includes(data.op))return await offer(data.op,scope,data,proof,verify,signal);
   if(data.op==='current'&&pending&&pending.role!==proof.role)return await join(pending,scope,data,proof,verify,signal);
   if(data.op==='action')return await pair.offer(scope,token,data,signal);
   if(data.op==='heartbeat'&&same(scope,candidate))return store.terminalHeartbeat(rev(),a,data).result;
   if(data.op==='heartbeat'&&a.role==='host'&&pair.waiting(scope))return await pair.join(scope,token,data,signal);
   if(data.op==='stop'){
    const result=await pair.stop(scope,token,data,signal);if(pending)cancel(pending);return result;
   }
   if(!['current','heartbeat','pause','resume'].includes(data.op))throw deny();
   const result=store.command(rev(),a,data).result;return result??{ended:true};
  }catch{throw deny();}
 }
 return Object.freeze({call,waitingSetup:()=>pending?.stage??null,waitingHint:()=>pair.waiting(scopeNow())});
}
function createProductionPrivateWire(){throw deny();}
module.exports={PRIVATE_HELP_WIRE_READY,createDemoPrivateWire,createProductionPrivateWire};
