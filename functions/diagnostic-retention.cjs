'use strict';
// Dedicated, bounded maintenance of diagnostic records only. No account listing,
// chat, media, raw log collection or changes to TURN. Admin SDK bypasses client rules.
const SESSION_MS=5*60_000, PROMPT_MS=2*60_000, ACTIVITY_MS=7*24*60*60_000;
const LEASE_MS=150_000, INTERVAL_MS=60_000;
const MAX_UIDS=100, MAX_VISITS=2000, MAX_DELETES=200;
const targets=[
  ['diagSessions',true,SESSION_MS],
  ['diagAskSessions',true,PROMPT_MS],
  ['lastActive',false,ACTIVITY_MS],
  // Legacy rows could contain raw UA/errors. They are no longer displayed or created.
  ['diag',false,0],['diagAsk',false,0],
];
function stale(path,value,now,ttl){
  if(value==null)return false;
  if(ttl===0)return true;
  const at=path==='lastActive'?value:value?.at;
  return !Number.isFinite(at)||at>now+10_000||at<=now-ttl;
}
async function retentionPass(db,now=Date.now(),{purgeLegacyOnly=false}={}){
  let visits=0,deletes=0,complete=true;
  const candidates=[];
  for(const [name,nested,ttl] of targets){
    if(purgeLegacyOnly&&ttl===0){await db.ref(name).remove();continue;}
    // Query only these exact branches, never the database root or Auth users.
    const tree=await db.ref(name).orderByKey().limitToFirst(MAX_UIDS+1).get();
    if(tree.numChildren()>MAX_UIDS)complete=false;
    let uids=0;
    const examine=s=>{
      if(++visits>MAX_VISITS){complete=false;return true;}
      if(stale(name,s.val(),now,ttl)){
        if(candidates.length>=MAX_DELETES){complete=false;return true;}
        candidates.push({ref:s.ref,name,ttl});
      }
      return false;
    };
    tree.forEach(uid=>{
      if(++uids>MAX_UIDS){complete=false;return true;}
      if(nested){
        if(!uid.hasChildren()){return examine(uid);}
        return uid.forEach(examine);
      }
      return examine(uid);
    });
  }
  for(const {ref,name,ttl} of candidates){
    // Recheck freshness atomically: a client's new heartbeat must survive the sweep.
    // RTDB transactions may initially invoke the updater with null when the
    // exact child is absent from the local cache, even after a parent query.
    // Propose null (conditional CAS) rather than abort, so Firebase retries
    // against the server's real value; preserve a newer heartbeat on retry.
    const result=await ref.transaction(v=>v==null||stale(name,v,Date.now(),ttl)?null:undefined);
    if(result.committed)deletes++;
  }
  return {complete,visits:Math.min(visits,MAX_VISITS),deletes};
}
function startDiagnosticMaintenance(db,{enabled=false,now=Date.now,report=()=>{},purgeLegacyOnly=false,verify=async()=>{}}={}){
  if(!enabled)return {stop(){},run:async()=>false}; // default: no access or writes
  const flag=db.ref('diagRollout');
  let active=true,busy=false,timer;
  const revoke=()=>flag.remove();
  async function verified(){
    try{await verify();return active;}
    catch{active=false;clearInterval(timer);try{await revoke();}catch{}report('diagnostics worker authorization unavailable; rollout paused');return false;}
  }
  async function run(){
    if(!active||busy)return false;
    busy=true;
    try{
      if(!await verified())return false;
      const result=await retentionPass(db,now(),{purgeLegacyOnly});
      if(!active)return false;
      if(!result.complete){await revoke();report('diagnostics retention budget exceeded; rollout paused');return false;}
      // Old clients accept only boolean true; they remain off. Only a current,
      // successful, explicitly authorized worker can renew this short lease.
      if(!await verified())return false;
      await flag.set({schema:1,enabled:true,until:now()+LEASE_MS});
      if(!active){await revoke();return false;}
      return true;
    }catch{if(active){try{await revoke();}catch{/* disconnected: lease expires */}report('diagnostics maintenance unavailable; rollout paused');}return false;}
    finally{busy=false;}
  }
  void run();
  timer=setInterval(()=>void run(),INTERVAL_MS);timer.unref?.();
  return {run,stop(){active=false;clearInterval(timer);return revoke().catch(()=>{});}};
}
module.exports={SESSION_MS,PROMPT_MS,ACTIVITY_MS,LEASE_MS,MAX_UIDS,MAX_VISITS,MAX_DELETES,stale,retentionPass,startDiagnosticMaintenance};
