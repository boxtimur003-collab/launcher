// Один разбор ссылок и расчёт синхронизации для сайта, EXE и APK.
export function parseVideo(link) {
  let u;
  try { u = new URL(link.trim()); } catch { return null; }
  if (u.protocol !== 'https:' || u.username || u.password || u.port) return null;
  const host=u.hostname.replace(/^(www\.|m\.)/,'');
  let id;
  if(host==='youtu.be') id=u.pathname.slice(1).split('/')[0];
  if(host==='youtube.com') id=u.pathname==='/watch'?u.searchParams.get('v'):u.pathname.match(/^\/(?:shorts|live|embed)\/([\w-]{11})(?:\/|$)/)?.[1];
  if(id&&/^[\w-]{11}$/.test(id))return{kind:'youtube',src:`https://www.youtube.com/embed/${id}?enablejsapi=1&playsinline=1`};
  if(host==='rutube.ru'){
    const m=u.pathname.match(/^\/(?:video|shorts|live\/video|play\/embed)\/(?:private\/)?(\w+)(?:\/|$)/);
    if(m){const p=u.searchParams.get('p');return{kind:'rutube',src:`https://rutube.ru/play/embed/${m[1]}${p&&/^[\w-]+$/.test(p)?'?p='+p:''}`}}
  }
  if(host==='vk.com'||host==='vk.ru'||host==='vkvideo.ru'||host==='vkvideo.com'){
    const m=(u.searchParams.get('z')||u.pathname).match(/(?:^|\/)(?:video|clip)(-?\d+)_(\d+)(?:[/?#]|$)/);
    const oid=m?.[1]||(u.pathname==='/video_ext.php'?u.searchParams.get('oid'):null);
    const vid=m?.[2]||(u.pathname==='/video_ext.php'?u.searchParams.get('id'):null);
    if(oid&&vid&&/^-?\d+$/.test(oid)&&/^\d+$/.test(vid)){
      const p=new URLSearchParams({oid,id:vid});
      const hash=u.searchParams.get('hash');if(hash&&/^[a-zA-Z0-9_-]+$/.test(hash))p.set('hash',hash);
      // The SDK lives on the other Hosting origin, so the embedded wrapper
      // can use its real origin without gaining access to app Auth/storage.
      const wrapper=globalThis.location?.origin==='https://timurcall.firebaseapp.com'?'https://timurcall.web.app':'https://timurcall.firebaseapp.com';
      return{kind:'vk',src:wrapper+'/vk-player.html?v=46&'+p};
    }
  }
  if(host==='reddit.com'){
    const m=u.pathname.match(/^(\/r\/\w+\/comments\/[\w/%-]+)/);
    if(m)return{kind:'reddit',src:'https://embed.reddit.com'+m[1]};
  }
  if(/\.(mp4|webm|m3u8)$/i.test(u.pathname))return{kind:'file',src:u.href};
  return null;
}
export const safeTime = value => Number.isFinite(value) ? Math.max(0,value) : 0;
export const clampTime = (time,length) => length>0 ? Math.min(safeTime(time),length) : safeTime(time);
export const atVideoEnd = (time,length) => Number.isFinite(length)&&length>0&&safeTime(time)>=length-Math.min(.15,length*.05);
export function targetTime(state, now, offset=0, length=0) {
  const elapsed=state.playing&&Number.isFinite(state.at)?Math.max(0,now+offset-state.at)/1000:0;
  return clampTime(safeTime(state.pos)+elapsed,length);
}
/** DOM-адаптер плеера; его одинаково используют сайт и React. */
export function mountPlayer(container,video,onError=()=>{}) {
  container.replaceChildren();
  if(video.kind==='file'){
    const v=document.createElement('video');v.playsInline=true;v.preload='auto';
    const isHls=new URL(video.src).pathname.endsWith('.m3u8');let hls=null,alive=true,ongoing=isHls;
    if(isHls&&!v.canPlayType('application/vnd.apple.mpegurl')){
      void import('./hls.mjs').then(({default:Hls})=>{
        if(!alive)return;if(!Hls.isSupported()){onError('Этот браузер не поддерживает потоковое видео.');return}
        hls=new Hls({startPosition:0,enableWorker:true,liveDurationInfinity:false,maxBufferLength:40,backBufferLength:60});
        hls.on(Hls.Events.LEVEL_LOADED,(_,d)=>{ongoing=!!d.details.live});
        hls.on(Hls.Events.ERROR,(_,d)=>{if(d.fatal)onError('Ошибка потока: '+d.details)});
        hls.loadSource(video.src);hls.attachMedia(v)
      }).catch(()=>onError('Не удалось запустить потоковый плеер.'));
    }else{v.src=video.src;if(isHls){const detect=async()=>{try{const r=await fetch(video.src,{cache:'no-store'});if(r.ok)ongoing=!(await r.text()).includes('#EXT-X-ENDLIST')}catch{}};void detect();v.addEventListener('durationchange',detect);}}

    // Автозапуск со звуком браузер может запретить: тогда играем без звука и просим нажать кнопку.
    const start=()=>v.play().catch(e=>{if(e?.name!=='NotAllowedError')return;v.muted=true;void v.play().catch(()=>{});onError('Звук выключен браузером. Нажмите 🔊.')});
    v.addEventListener('error',()=>onError('Не удалось открыть видеофайл.'));
    container.append(v);
    const length=()=>safeTime(v.duration)||((v.seekable.length&&safeTime(v.seekable.end(v.seekable.length-1)))||0);
    return{time:()=>safeTime(v.currentTime),length,ongoing:()=>ongoing,ready:()=>v.readyState>0,
      paused:()=>v.paused,play:()=>{void start()},busy:()=>v.seeking||(!v.paused&&v.readyState<3),
      volume:x=>{v.volume=x;v.muted=x===0},pause:()=>v.pause(),
      seek:t=>{if(v.readyState>0)v.currentTime=clampTime(t,length())},
      destroy:()=>{alive=false;hls?.destroy();v.pause();v.removeAttribute('src');v.load();v.remove()}};
  }
  const f=document.createElement('iframe');
  f.title='Видеоплеер';f.allow='autoplay; fullscreen; encrypted-media; picture-in-picture';f.allowFullscreen=true;
  f.src=video.kind==='youtube'?video.src+'&controls=0&rel=0&disablekb=1&fs=0':video.src;
  if(video.kind==='vk'){
    const wrapperOrigin=new URL(video.src).origin;
    if(wrapperOrigin===globalThis.location?.origin){onError('VK: нельзя загружать внешний SDK в origin приложения.');return{time:()=>0,length:()=>0,ready:()=>false,paused:()=>true,play(){},pause(){},seek(){},destroy(){}}}
    f.setAttribute('sandbox','allow-scripts allow-same-origin allow-presentation');
  }
  container.append(f);
  if(video.kind==='reddit')return{time:()=>0,length:()=>0,ready:()=>false,paused:()=>true,play(){},pause(){},seek(){},destroy:()=>f.remove()};
  let time=0,length=0,paused=true,ready=false,reportedError=false,ad=false;
  const origin=new URL(video.src).origin;
  const send=(message)=>f.contentWindow?.postMessage(video.kind==='vk'?message:JSON.stringify(message),origin);
  const receive=e=>{
    if(e.source!==f.contentWindow||e.origin!==origin)return;
    let d=e.data;
    if(typeof d==='string')try{d=JSON.parse(d)}catch{return}
    if(!d||typeof d!=='object')return;
    if(video.kind==='vk'){
      if(d.type!=='timor-vk-state')return;
      if(d.error&&!reportedError){reportedError=true;onError(d.message||'VK Видео недоступно. Проверьте ссылку и ограничения ролика.')}
      if(d.ready){ready=true;ad=!!d.ad;time=safeTime(d.time);length=safeTime(d.length);paused=!!d.paused}
      return;
    }
    if(video.kind==='youtube'){
      if(d.event==='onReady')ready=true;
      if(Number.isFinite(d.info?.currentTime)){time=safeTime(d.info.currentTime);ready=true}
      if(Number.isFinite(d.info?.duration))length=safeTime(d.info.duration);
      if(Number.isFinite(d.info?.playerState))paused=d.info.playerState!==1;
      if(d.event==='onError'&&!reportedError){reportedError=true;onError('YouTube не разрешает воспроизвести это видео.')}
    }else{
      if(d.type==='player:ready'||d.type==='player:currentTime'||d.type==='player:changeState')ready=true;
      if(Number.isFinite(d.data?.duration))length=safeTime(d.data.duration);
      if(d.type==='player:currentTime'&&Number.isFinite(d.data?.time))time=safeTime(d.data.time);
      if(d.type==='player:changeState')paused=d.data?.state!=='playing';
    }
  };
  window.addEventListener('message',receive);
  const hello=video.kind==='youtube'?setInterval(()=>send({event:'listening'}),1000):null;
  const timeout=setTimeout(()=>{if(!ready&&!reportedError)onError(video.kind==='vk'?'VK не подтвердил готовность. Проверьте доступность ролика или попробуйте «Загрузить с сайта».':'Плеер ещё не отвечает. Проверьте доступность видео.')},25000);
  const command=(name,t)=>{
    if(video.kind==='vk')send({type:'timor-vk-command',command:name,time:t});
    else if(video.kind==='youtube')send({event:'command',func:name==='play'?'playVideo':name==='pause'?'pauseVideo':'seekTo',args:name==='seek'?[t,true]:[]});
    else send({type:'player:'+(name==='seek'?'setCurrentTime':name),data:name==='seek'?{time:t}:{}});
  };
  return{time:()=>time,length:()=>length,ready:()=>ready,paused:()=>paused,ad:()=>ad,
    play:()=>command('play'),pause:()=>command('pause'),seek:t=>command('seek',clampTime(t,length)),
    destroy:()=>{window.removeEventListener('message',receive);if(hello!==null)clearInterval(hello);clearTimeout(timeout);f.remove()}};
}
