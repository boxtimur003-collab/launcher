import retention from '../diagnostic-retention.cjs';
import policy from '../account-policy.cjs';
const {startDiagnosticMaintenance}=retention,{isOwner}=policy;
function accept(job,now){
  if(!job||job.claimed||!Number.isFinite(job.at)||job.at>now+3000||now-job.at>15000||typeof job.payload!=='string'||job.payload.length>7000)return null;
  try{const data=JSON.parse(job.payload);return ['list','delete','search'].includes(data?.action)?data:null;}catch{return null;}
}
const freshMatch=(v,expected,now)=>v?.at===expected.at&&v.payload===expected.payload&&accept(v,now);
export const claimUpdate=(expected,now)=>v=>v==null?null:freshMatch(v,expected,now)?{...v,claimed:now}:undefined;
export const staleUpdate=(now)=>v=>v==null?null:Number.isFinite(v.at)&&now-v.at>120000?null:undefined;
export function startScopedQueue({db,pinnedOwner,verify,accounts,search,accountsEnabled=false,diagnosticsEnabled=false,now=Date.now,report=()=>{},onFatal=()=>{}}){
  const jobs=db.ref('cinemaJobs/'+pinnedOwner),replies=db.ref('cinemaReplies/'+pinnedOwner),pending=new Set(),timers=new Set(),queued=new Set();
  let active=true,inFlight=0,interval,maintenance,stopped=Promise.resolve();
  const generic=()=>report('Scoped worker request unavailable');
  const stop=()=>{if(!active)return stopped;active=false;jobs.off('child_added',onJob);clearInterval(interval);for(const t of timers)clearTimeout(t);timers.clear();queued.clear();stopped=Promise.resolve(maintenance?.stop()).catch(()=>{});return stopped;};
  const verified=async()=>{try{const u=await verify();if(!isOwner(u)||u.uid!==pinnedOwner)throw Error();return active;}catch{const fatal=active;await stop();generic();if(fatal)onFatal();return false;}};
  async function processOne(snap){
    const id=snap.key,row=snap.val();
    if(!active||!(/^[a-f0-9]{32}$/).test(id)||pending.has(id))return;
    if(!accept(row,now())){if(Number.isFinite(row?.at)&&now()-row.at>120000&&await verified())await snap.ref.transaction(staleUpdate(now()),undefined,false);return;}
    if(inFlight>=3){if(queued.has(id)||queued.size>=100)return;queued.add(id);const t=setTimeout(()=>{timers.delete(t);queued.delete(id);void processOne(snap).catch(generic);},1000);timers.add(t);return;}
    pending.add(id);inFlight++;
    try{
      if(!await verified())return;
      const at=now(),claim=await snap.ref.transaction(claimUpdate(row,at),undefined,false),claimed=claim.snapshot.val();
      if(!claim.committed||claimed?.claimed!==at||claimed.payload!==row.payload||claimed.at!==row.at)return;
      if(!await verified()||now()-row.at>15000)return;
      const data=accept(row,now());if(!data)return;
      let body;
      try{
        if(data.action!=='search'&&!accountsEnabled)throw Error();
        body={result:await (data.action==='search'?search(data):accounts(data))};
      }catch(e){body={error:e.code==='failed-precondition'&&data.action==='search'?'Ключ видеосервиса не настроен. Откройте поиск на сайте.':'Сервер не смог выполнить запрос. Проверьте права и подключение.'};}
      if(!await verified())return;
      await db.ref().update({['cinemaJobs/'+pinnedOwner+'/'+id]:null,['cinemaReplies/'+pinnedOwner+'/'+id]:{at:now(),body:JSON.stringify(body)}});
    }finally{pending.delete(id);inFlight--;}
  }
  const onJob=s=>void processOne(s).catch(generic);
  async function sweep(root){
    if(!await verified())return;
    const tree=await root.orderByKey().limitToFirst(201).get(),stale=[];
    tree.forEach(s=>{if(Number.isFinite(s.val()?.at)&&now()-s.val().at>120000)stale.push(s.ref);});
    for(const ref of stale){if(!await verified())return;await ref.transaction(staleUpdate(now()),undefined,false);}
  }
  const cleanup=()=>void Promise.all([sweep(jobs),sweep(replies)]).catch(generic);
  jobs.on('child_added',onJob,()=>{generic();stop();});
  cleanup();interval=setInterval(cleanup,120000);interval.unref?.();
  maintenance=startDiagnosticMaintenance(db,{enabled:accountsEnabled&&diagnosticsEnabled,purgeLegacyOnly:true,verify:async()=>{if(!await verified())throw Error();},now,report});
  return {stop,runMaintenance:()=>maintenance.run(),processOne,sweep};
}
