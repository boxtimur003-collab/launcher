// Общий WebRTC-канал кинозала. Все ресурсы закрываются и при ошибке, и при потере доступа.
export const normalizeVoiceVolume=value=>typeof value==='number'&&Number.isFinite(value)?Math.min(100,Math.max(0,Math.round(value))):100;
export function loadVoiceVolume(){try{const v=localStorage.getItem('timor.cinema.voice.volume');return v===null?100:normalizeVoiceVolume(Number(v))}catch{return 100}}
export function saveVoiceVolume(value){const vol=normalizeVoiceVolume(value);try{localStorage.setItem('timor.cinema.voice.volume',String(vol))}catch{}return vol}
const waitForVoiceSetup=p=>new Promise((resolve,reject)=>{
  const timer=setTimeout(()=>reject(Error('Voice connection timed out')),10000);
  Promise.resolve(p).then(v=>{clearTimeout(timer);resolve(v)},e=>{clearTimeout(timer);reject(e)});
});
// Старые клиенты не присылают флаги, а повреждённые записи не должны ломать интерфейс.
export function normalizeVoiceRoster(value){
  if(!value||typeof value!=='object')return {};
  return Object.fromEntries(Object.entries(value).filter(([uid,v])=>uid&&v&&typeof v==='object'&&typeof v.sid==='string'&&v.sid.length>0).map(([uid,v])=>[uid,{sid:v.sid,name:typeof v.name==='string'?v.name.slice(0,80):'Участник',muted:v.muted===true,speaking:v.muted!==true&&v.speaking===true}]));
}
export async function joinVoice({D,db,room,me,name,ice,onClose=()=>{}}) {
  const mic=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true}});
  const sid=crypto.randomUUID?.()||Math.random().toString(36).slice(2),base=`watch/${room}`;
  const self=D.ref(db,`${base}/voice/${me}`),inbox=D.ref(db,`${base}/sig/${me}`);
  const peers=new Map(),unsub=[],disconnect=D.onDisconnect(self);
  let closed=false,registered=false,roster={},muted=false,speaking=false,ctx,timer,volume=loadVoiceVolume();
  const drop=u=>{const p=peers.get(u);if(p){p.pc.close();p.audio.pause();p.audio.srcObject=null;peers.delete(u)}};
  const finish=(remove=true,notify=false)=>{
    if(closed)return;closed=true;unsub.splice(0).forEach(off=>off());for(const u of [...peers.keys()])drop(u);
    clearInterval(timer);void ctx?.close().catch(()=>{});mic.getTracks().forEach(t=>t.stop());
    void disconnect.cancel().catch(()=>{});
    // У другой вкладки может быть новый sid — не удаляем её присутствие.
    if(remove&&registered)void D.runTransaction(self,v=>v?.sid===sid?null:undefined).catch(()=>{});
    if(notify)onClose();
  };
  const publish=()=>{if(!closed&&registered)void D.runTransaction(self,v=>v?.sid===sid?{...v,muted,speaking}:undefined).catch(()=>{})};
  const send=(u,t,d)=>{if(!closed)return D.push(D.ref(db,`${base}/sig/${u}`),{from:me,s:sid,t,d:JSON.stringify(d)}).catch(()=>{})};
  const peer=(u,their)=>{
    let p=peers.get(u);if(p?.sid===their)return p;drop(u);
    const pc=new RTCPeerConnection({iceServers:ice}),audio=new Audio();
    audio.autoplay=true;audio.volume=volume/100;p={pc,audio,sid:their,wait:[],chain:Promise.resolve()};peers.set(u,p);
    mic.getTracks().forEach(t=>pc.addTrack(t,mic));
    pc.ontrack=e=>{audio.srcObject=e.streams[0]||new MediaStream([e.track]);void audio.play().catch(()=>{})};
    pc.onicecandidate=e=>{if(e.candidate)send(u,their,{ice:e.candidate.toJSON()})};
    return p;
  };
  const handle=async(u,p,d)=>{
    if(closed||peers.get(u)!==p||!d||typeof d!=='object')return;
    if(d.ice){if(p.pc.remoteDescription)await p.pc.addIceCandidate(d.ice);else if(p.wait.length<100)p.wait.push(d.ice);return}
    if(!d.sdp||!['offer','answer'].includes(d.sdp.type))return;
    await p.pc.setRemoteDescription(d.sdp);
    for(const c of p.wait.splice(0))await p.pc.addIceCandidate(c);
    if(d.sdp.type==='offer'){await p.pc.setLocalDescription();send(u,p.sid,{sdp:p.pc.localDescription.toJSON()})}
  };
  try{
    await waitForVoiceSetup(D.remove(inbox));
    await waitForVoiceSetup(disconnect.remove().then(()=>{if(closed)void disconnect.cancel().catch(()=>{})}));
    await waitForVoiceSetup(D.set(self,{name,sid,muted:false,speaking:false}).then(()=>{
      registered=true;if(closed)void D.runTransaction(self,v=>v?.sid===sid?null:undefined).catch(()=>{});
    }));
    unsub.push(D.onValue(D.ref(db,`${base}/voice`),s=>{
      if(closed)return;roster=normalizeVoiceRoster(s.val());
      if(roster[me]?.sid!==sid){finish(false,true);return}
      for(const [u,p] of peers)if(roster[u]?.sid!==p.sid)drop(u);
      for(const [u,v] of Object.entries(roster)){
        if(u===me||me>u||typeof v.sid!=='string'||peers.get(u)?.sid===v.sid)continue;
        try{const p=peer(u,v.sid);p.chain=p.chain.then(async()=>{if(closed)return;await p.pc.setLocalDescription();send(u,v.sid,{sdp:p.pc.localDescription.toJSON()})}).catch(()=>{})}catch{}
      }
    },()=>finish(false,true)));
    unsub.push(D.onChildAdded(inbox,s=>{
      const m=s.val();void D.remove(s.ref).catch(()=>{});
      if(closed||!m||m.t!==sid||typeof m.from!=='string'||m.from===me||typeof m.s!=='string'||typeof m.d!=='string'||m.d.length>100000)return;
      try{
        if(roster[m.from]&&roster[m.from].sid!==m.s)return;
        const d=JSON.parse(m.d),p=peer(m.from,m.s);
        p.chain=p.chain.then(()=>handle(m.from,p,d)).catch(()=>{});
      }catch{}
    },()=>finish(false,true)));
    // Уровень звука измеряется локально; в базу отправляется только изменение статуса.
    try {
      const AC=window.AudioContext||window.webkitAudioContext;ctx=new AC();
      const analyser=ctx.createAnalyser();analyser.fftSize=512;ctx.createMediaStreamSource(mic).connect(analyser);
      void ctx.resume().catch(()=>{});const samples=new Uint8Array(analyser.fftSize);let quiet=0;
      timer=setInterval(()=>{
        if(closed)return;analyser.getByteTimeDomainData(samples);
        const rms=Math.sqrt(samples.reduce((sum,v)=>sum+((v-128)/128)**2,0)/samples.length);
        const talking=!muted&&rms>.025;if(talking)quiet=0;else quiet++;
        const next=!muted&&(talking||(speaking&&quiet<3));if(next!==speaking){speaking=next;publish()}
      },200);
    }catch{}
    if(closed)throw Error('Доступ к голосу закрыт');
    return{mute(on){muted=!!on;if(muted)speaking=false;mic.getAudioTracks().forEach(t=>{t.enabled=!muted});publish()},setVolume(value){volume=saveVoiceVolume(value);for(const p of peers.values())p.audio.volume=volume/100},resume(){void ctx?.resume().catch(()=>{});for(const p of peers.values())void p.audio.play().catch(()=>{})},leave(){finish()}};
  }catch(e){finish();throw e}
}
