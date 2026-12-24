'use strict';
const {isOwner,validUid}=require('./account-policy.cjs');
const {startDiagnosticMaintenance}=require('./diagnostic-retention.cjs');
function accept(job,now){
  if(!job||job.claimed||!Number.isFinite(job.at)||job.at>now+3000||now-job.at>15000||typeof job.payload!=='string'||job.payload.length>7000)return null;
  try{
    const data=JSON.parse(job.payload);
    return ['list','delete','search'].includes(data?.action)?data:null;
  }catch{return null}
}
function start(db,auth,handlers){
  const jobs=db.ref('cinemaJobs'),replies=db.ref('cinemaReplies');
  const pending=new Set(),subscriptions=new Map();
  let active=0;
  async function processOne(uid,snap){
    const id=snap.key,key=uid+'/'+id;
    if(!validUid(uid)||!(/^[a-f0-9]{32}$/).test(id)||pending.has(key))return;
    const data=accept(snap.val(),Date.now());
    if(!data){if(Date.now()-snap.val()?.at>120000)await snap.ref.remove();return}
    if(active>=3){
      setTimeout(()=>void processOne(uid,snap).catch(fail),1000);
      return;
    }
    pending.add(key);active++;
    try{
      const claim=await snap.ref.transaction(v=>v?.payload===snap.val().payload&&accept(v,Date.now())?{...v,claimed:Date.now()}:undefined);
      if(!claim.committed)return;
      let body;
      try{
        if(data.action!=='search'&&process.env.CINEMA_ACCOUNTS!=='enabled')throw Error();
        const actor=await auth.getUser(uid);
        if(!isOwner(actor)||Date.now()-snap.val().at>15000)throw Error();
        const request={auth:{uid,token:{email:actor.email,email_verified:actor.emailVerified}},data};
        const run=data.action==='search'?handlers.search:handlers.accounts;
        body={result:await run(request)};
      }catch(e){
        body={error:e.code==='failed-precondition'&&data.action==='search'?'Ключ видеосервиса не настроен. Откройте поиск на сайте.':'Сервер не смог выполнить запрос. Проверьте права и подключение.'};
      }
      await db.ref().update({['cinemaJobs/'+key]:null,['cinemaReplies/'+key]:{at:Date.now(),body:JSON.stringify(body)}});
    }finally{active--;pending.delete(key)}
  }
  const fail=()=>console.error('Cinema worker: request failed');
  jobs.on('child_added',user=>{
    if(subscriptions.has(user.key))return;
    const fn=s=>void processOne(user.key,s).catch(fail);
    subscriptions.set(user.key,fn);user.ref.on('child_added',fn,fail);
  },fail);
  jobs.on('child_removed',user=>{
    const fn=subscriptions.get(user.key);
    if(fn)user.ref.off('child_added',fn);
    subscriptions.delete(user.key);
  });
  async function sweep(root){
    const tree=await root.get(),patch={};
    tree.forEach(u=>{u.forEach(s=>{if(Date.now()-s.val()?.at>120000)patch[u.key+'/'+s.key]=null})});
    if(Object.keys(patch).length)await root.update(patch);
  }
  const cleanup=()=>void Promise.all([sweep(jobs),sweep(replies)]).catch(fail);
  cleanup();setInterval(cleanup,120000);
  // Opt-in must be configured only after the account deletion handler and RTDB
  // rules have been deployed and verified. Both are required for diagnostics.
  startDiagnosticMaintenance(db,{enabled:process.env.CINEMA_DIAGNOSTICS==='enabled'&&process.env.CINEMA_ACCOUNTS==='enabled',report:msg=>console.warn(msg)});
  console.log('Cinema worker started. No inbound port.');
}
module.exports={accept,start};
