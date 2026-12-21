// One-shot, owner-only RPC. No Firebase credentials in jobs or responses.
export function callVps(D,db,user,data){
  if(!user?.uid||!user.emailVerified||user.email?.toLowerCase()!=='boxtimur003@gmail.com')throw Error('Доступ только владельцу.');
  const id=Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('');
  const key=user.uid+'/'+id,reply=D.ref(db,'cinemaReplies/'+key);
  return new Promise((resolve,reject)=>{
    let done=false,stop=()=>{};
    const finish=(err,value)=>{
      if(done)return;
      done=true;clearTimeout(timer);stop();
      if(err)reject(err);else resolve(value);
    };
    const timer=setTimeout(()=>finish(Error(data.action==='delete'?'Нет подтверждения удаления. Сначала обновите список.':'Сервер кинозала не ответил.')),data.action==='delete'?65000:16000);
    const denied=()=>finish(Error('Нет доступа к серверу. Проверьте вход и правила Firebase.'));
    stop=D.onValue(reply,s=>{
      const v=s.val();if(!v||done)return;
      try{const body=JSON.parse(v.body);finish(body.error?Error(body.error):null,body.result)}
      catch{finish(Error('Ошибка ответа сервера.'))}
      void D.set(reply,null).catch(()=>{});
    },denied);
    if(done){stop();return}
    D.set(D.ref(db,'cinemaJobs/'+key),{at:Date.now(),payload:JSON.stringify(data)}).catch(denied);
  });
}
