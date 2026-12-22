// Трансляция вкладки ведущего зрителям. Свои соединения и своя ветка базы: голосовой чат не затрагивается.
export function mountCast({D,db,room,me,owner,ice,onStart,onStop,fail}){
  const R=k=>D.ref(db,'watch/'+room+'/'+k),peers=new Map(),offs=[];
  let stream=null,cast=null,live=true,hello=0;
  const send=(to,m)=>D.set(D.push(R('castSig/'+to)),{from:me,...m}).catch(()=>{});
  const drop=uid=>{peers.get(uid)?.pc.close();peers.delete(uid)};
  const peer=uid=>{
    drop(uid);
    const pc=new RTCPeerConnection({iceServers:ice}),p={pc,wait:[]};peers.set(uid,p);
    pc.onicecandidate=e=>{if(e.candidate&&cast)send(uid,{cast:cast.id,ice:JSON.stringify(e.candidate)})};
    return p;
  };
  const reset=()=>{clearInterval(hello);[...peers.keys()].forEach(drop)};
  async function signal(m){
    if(!cast||m.cast!==cast.id)return;
    let p=peers.get(m.from);
    if(owner&&m.join){
      if(!stream)return;
      p=peer(m.from);stream.getTracks().forEach(t=>p.pc.addTrack(t,stream));
      await p.pc.setLocalDescription(await p.pc.createOffer());
      return send(m.from,{cast:cast.id,sdp:JSON.stringify(p.pc.localDescription)});
    }
    if(!owner&&m.from!==cast.owner)return;
    if(m.sdp){
      const d=JSON.parse(m.sdp);
      if(!owner){
        clearInterval(hello);const early=p&&!p.pc.remoteDescription?p.wait:[];p=peer(m.from);p.wait=early;
        const box=onStart();
        p.pc.ontrack=e=>{if(box.srcObject!==e.streams[0]){box.srcObject=e.streams[0];box.play().catch(()=>{box.muted=true;box.play().catch(()=>{})})}};
        p.pc.onconnectionstatechange=()=>{if(p.pc.connectionState==='failed'){fail('Трансляция прервалась. Переподключаем…');join()}};
      }
      if(!p)return;
      await p.pc.setRemoteDescription(d);
      for(const c of p.wait.splice(0))await p.pc.addIceCandidate(c);
      if(!owner){await p.pc.setLocalDescription(await p.pc.createAnswer());send(m.from,{cast:cast.id,sdp:JSON.stringify(p.pc.localDescription)})}
    }else if(m.ice){
      // Кандидат может прийти раньше описания соединения.
      if(!p){p=peer(m.from)}
      const c=JSON.parse(m.ice);
      if(p.pc.remoteDescription)await p.pc.addIceCandidate(c);else p.wait.push(c);
    }
  }
  function join(){
    clearInterval(hello);
    const ask=()=>{if(cast)send(cast.owner,{cast:cast.id,join:true})};
    ask();hello=setInterval(ask,8000);
  }
  let chain=Promise.resolve();
  offs.push(D.onChildAdded(R('castSig/'+me),s=>{
    const m=s.val();void D.remove(s.ref).catch(()=>{});
    chain=chain.then(()=>live&&signal(m)).catch(()=>fail('Не удалось подключить трансляцию.'));
  }));
  if(!owner)offs.push(D.onValue(R('cast'),s=>{
    const v=s.val();if(v?.id===cast?.id)return;
    reset();cast=v;
    if(v){onStart();join()}else onStop();
  }));
  else void D.remove(R('cast')).catch(()=>{});
  async function stop(){
    if(!stream)return;
    stream.getTracks().forEach(t=>t.stop());stream=null;cast=null;reset();onStop();
    await D.remove(R('cast')).catch(()=>{});
  }
  return{
    active:()=>!!cast,
    async start(){
      const s=await navigator.mediaDevices.getDisplayMedia({video:{frameRate:30,height:{max:720}},audio:{echoCancellation:false,noiseSuppression:false,autoGainControl:false},selfBrowserSurface:'exclude'});
      if(!live||!s.getAudioTracks().length){s.getTracks().forEach(t=>t.stop());if(live)fail('Выберите именно вкладку с видео и включите «Поделиться звуком вкладки».');return}
      stream=s;cast={id:String(Date.now()),owner:me};
      s.getVideoTracks()[0].onended=()=>void stop();
      onStart();
      try{const node=R('cast');await D.onDisconnect(node).remove();await D.set(node,cast)}
      catch{await stop();fail('Не удалось начать трансляцию. Опубликуйте правила базы.')}
    },
    stop,
    destroy(){live=false;void stop();reset();offs.forEach(f=>f())}
  };
}
