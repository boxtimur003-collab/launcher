// VK SDK runs on the separate Hosting origin, not on the chat app's origin.
const query=new URLSearchParams(location.search),oid=query.get('oid'),id=query.get('id'),hash=query.get('hash');
const allowed=new Set(['https://timurcall.web.app','https://timurcall.firebaseapp.com','https://localhost','http://localhost','null','file://']);
let destination='*';try{const origin=new URL(document.referrer).origin;if(allowed.has(origin)&&origin!=='null')destination=origin}catch{}
const notify=data=>parent.postMessage({type:'timor-vk-state',...data},destination);
const status=document.getElementById('status');
if(!oid||!id||! /^-?\d+$/.test(oid)||! /^\d+$/.test(id)){
  status.textContent='Некорректная ссылка VK Видео';notify({error:true,message:status.textContent});
}else{
  const params=new URLSearchParams({oid,id,hd:'2',js_api:'1'});
  if(hash&&/^[\w-]+$/.test(hash))params.set('hash',hash);
  const iframe=document.createElement('iframe'),sdk=document.createElement('script');
  let player=null,loaded=false,sdkReady=false,ready=false,paused=true,ad=false,adTimer=0,ended=false,failed=false;
  const fail=message=>{if(ended||failed)return;failed=true;status.hidden=false;status.textContent=message;notify({error:true,message})};
  const report=()=>{
    if(!player||ended)return;
    try{const state=player.getState?.();if(state&&state!=='uninited'&&state!=='error')ready=true;
      if(!ready)return;
      if(state==='playing')paused=false;else if(['paused','unstarted','ended'].includes(state))paused=true;
      status.hidden=true;notify({ready:true,paused,ad,time:Number(player.getCurrentTime())||0,length:Number(player.getDuration())||0})
    }catch{}
  };
  const setAd=on=>{clearTimeout(adTimer);ad=on;if(on)adTimer=setTimeout(()=>setAd(false),90000);report()};
  const init=()=>{
    if(!loaded||!sdkReady||player||ended)return;
    try{player=window.VK.VideoPlayer(iframe);
      player.on('inited',()=>{ready=true;report()});
      for(const event of ['started','resumed'])player.on(event,()=>{paused=false;ready=true;setAd(false);report()});
      for(const event of ['paused','ended'])player.on(event,()=>{paused=true;if(event==='ended')setAd(false);report()});
      for(const event of ['timeupdate','seeked'])player.on(event,()=>{ready=true;report()});
      player.on('adStarted',()=>{ready=true;setAd(true)});
      player.on('adCompleted',()=>setAd(false));
      player.on('error',()=>fail('VK Видео не разрешил воспроизведение. Код: '+(player.getErrorCode?.()||'неизвестен')));
    }catch(e){fail('Не удалось подключить VK SDK: '+e.message)}
  };
  iframe.allow='autoplay; encrypted-media; fullscreen; picture-in-picture';iframe.allowFullscreen=true;
  iframe.addEventListener('load',()=>{loaded=true;init()},{once:true});
  iframe.addEventListener('error',()=>fail('Не удалось открыть встроенный плеер VK.'),{once:true});
  iframe.src='https://vkvideo.ru/video_ext.php?'+params;
  sdk.src='https://vkvideo.ru/js/api/videoplayer.js';
  sdk.onerror=()=>fail('Официальный VK SDK недоступен. Попробуйте загрузить разрешённый ролик на сервер.');
  sdk.onload=()=>{sdkReady=!!window.VK?.VideoPlayer;if(sdkReady)init();else fail('VK SDK загрузился, но не предоставил API плеера.')};
  document.body.append(iframe);document.head.append(sdk);
  const timer=setInterval(report,500),deadline=setTimeout(()=>{if(!ready)fail('VK не подтвердил готовность плеера. Попробуйте другой доступный ролик или загрузку на сервер.')},22000);
  window.addEventListener('message',e=>{
    if(e.source!==parent||!allowed.has(e.origin)||e.data?.type!=='timor-vk-command'||!player)return;
    const {command,time}=e.data;try{if(command==='play')player.play();else if(command==='pause')player.pause();else if(command==='seek'&&Number.isFinite(time))player.seek(Math.max(0,time))}catch{}
  });
  window.addEventListener('pagehide',()=>{ended=true;clearInterval(timer);clearTimeout(deadline);clearTimeout(adTimer);player?.destroy?.()},{once:true});
}
