'use strict';
// Demo only: private active-scope signed pair port; no HTTP route/token cache.
const {createDemoRendezvous}=require('./help-dual-self-rendezvous-draft.cjs');
const PRIVATE_HELP_PAIR_READY=false;
const deny=()=>Error('Private help pair unavailable');
function createDemoPrivatePairService({project,store,verifySelf,clock=()=>Date.now()}){
 if(project!=='demo-own-guidance-dual-self'||process.env.FIREBASE_AUTH_EMULATOR_HOST!=='127.0.0.1:9199'||!store||typeof verifySelf!=='function'||typeof clock!=='function')throw deny();
 const pin=store.snapshot().result.pin;if(!pin)throw deny();
 function actor(proof){
  if(!proof||proof.verified!==true||!Number.isSafeInteger(proof.exp)||proof.exp*1000<=clock()||!['host','helper'].includes(proof.role)||proof.role==='helper'&&proof.uid!==pin.ownerUid||proof.role==='host'&&proof.uid===pin.ownerUid)throw deny();
  return {verified:true,uid:proof.uid,role:proof.role,authTime:proof.authTime,googleSubjectSha256:proof.role==='helper'?pin.googleSubjectSha256:null};
 }
 const rendezvous=createDemoRendezvous({project,readCurrent:scope=>store.readCurrent(scope),retire:scope=>store.retire(scope),commit:async({scope,owner,host,verifyBoth,assertCurrent})=>{
  // Signed inputs live only in these active request closures. Check both live
  // identities immediately before one synchronous transaction, no awaits in lock.
  const dataOwner=await owner.execute(),dataHost=await host.execute();
  const proof=await verifyBoth();assertCurrent();
  const out=store.pairHint(store.snapshot().revision,scope,actor(proof.owner),dataOwner,actor(proof.host),dataHost).result;
  // SQLite and external Auth/rules cannot be atomic. Never release a receipt
  // after revocation, timeout, STOP or a stale hint; retire exact scope on error.
  await verifyBoth();assertCurrent();if(out.host.action.expiresAt<=clock())throw deny();
  return out;
 }});
 async function enter(role,scope,token,data,signal){
  if(signal?.aborted)throw deny();
  scope=structuredClone(scope);const frozen=structuredClone(data),verify=s=>verifySelf(token,scope,s);
  const own=await verify(AbortSignal.any([signal??new AbortController().signal,AbortSignal.timeout(300)]));
  if(own.role!==role)throw deny();store.preflightPair(scope,actor(own),frozen);
  const entry={scope,device:frozen.device,verify,execute:()=>frozen,signal};
  return role==='helper'?rendezvous.offer(entry):rendezvous.join(entry);
 }
 return Object.freeze({
  offer:(scope,token,data,signal)=>enter('helper',scope,token,data,signal),
  join:(scope,token,data,signal)=>enter('host',scope,token,data,signal),
  waiting:scope=>rendezvous.waiting(scope),
  pendingCount:()=>rendezvous.pendingCount(),
  async stop(scope,token,data,signal){
   scope=structuredClone(scope);data=structuredClone(data);const own=await verifySelf(token,scope,AbortSignal.any([signal??new AbortController().signal,AbortSignal.timeout(300)]));
   if(data?.op!=='stop'||data?.device!==(own.role==='host'?scope.hostDevice:scope.helperDevice)||data?.payload?.request!==scope.request||data?.payload?.generation!==scope.generation)throw deny();
   store.command(store.snapshot().revision,actor(own),data);
   await rendezvous.stop(scope);return {ok:true};
  }
 });
}
function createProductionPrivatePairService(){throw deny();}
module.exports={PRIVATE_HELP_PAIR_READY,createDemoPrivatePairService,createProductionPrivatePairService};
