// Внешний SDK работает только в отдельном sandbox-iframe, не в приложении/чатах.
const query=new URLSearchParams(location.search),oid=query.get('oid'),id=query.get('id'),hash=query.get('hash');
const notify=(data)=>parent.postMessage({type:'timor-vk-state',...data},'*');
const status=document.getElementById('status');
if(!oid||!id||! /^-?\d+$/.test(oid)||! /^\d+$/.test(id)){
  status.textContent='Некорректная ссылка VK Видео';notify({error:true});
}else{
  const params=new URLSearchParams({oid,id,hd:'2',js_api:'1'});
  if(hash&&/^[\w-]+$/.test(hash))params.set('hash',hash);
  const iframe=document.createElement('iframe');
  iframe.src='https://vk.com/video_ext.php?'+params;
  iframe.allow='autoplay; encrypted-media; fullscreen; picture-in-picture';
  iframe.allowFullscreen=true;
  document.body.append(iframe);
  const sdk=document.createElement('script');
  sdk.src='https://vk.com/js/api/videoplayer.js';
  let player,ready=false,paused=true,ad=false,adTimer=0;
  const report=()=>{
    if(!player||!ready)return;
    try{notify({ready:true,paused,ad,time:Number(player.getCurrentTime())||0,length:Number(player.getDuration())||0})}catch{}
  };
  const fail=()=>{status.hidden=false;status.textContent='VK Видео не удалось загрузить. Проверьте доступность ролика.';notify({error:true})};
  sdk.onerror=fail;
  sdk.onload=()=>{
    try{
      player=VK.VideoPlayer(iframe);
      player.on('inited',()=>{ready=true;status.hidden=true;report()});
      for(const event of ['started','resumed'])player.on(event,()=>{paused=false;ready=true;status.hidden=true;report()});
      for(const event of ['paused','ended'])player.on(event,()=>{paused=true;report()});
      player.on('timeupdate',()=>{ready=true;status.hidden=true;report()});
      player.on('error',fail);
      // Во время рекламы плеер отдаёт время ролика, а не фильма: синхронизацию надо остановить.
      const setAd=(on)=>{clearTimeout(adTimer);ad=on;if(on)adTimer=setTimeout(()=>setAd(false),90000);report()};
      player.on('adStarted',()=>{ready=true;status.hidden=true;setAd(true)});
      for(const event of ['adCompleted','resumed','ended'])player.on(event,()=>{if(ad)setAd(false)});
    }catch{fail()}
  };
  document.head.append(sdk);
  window.addEventListener('message',e=>{
    if(e.source!==parent||e.data?.type!=='timor-vk-command'||!player)return;
    const {command,time}=e.data;
    try{
      if(command==='play')player.play();
      if(command==='pause')player.pause();
      if(command==='seek'&&Number.isFinite(time))player.seek(Math.max(0,time));
    }catch{}
  });
  const timer=setInterval(report,500);
  window.addEventListener('pagehide',()=>{clearInterval(timer);player?.destroy?.()},{once:true});
}
