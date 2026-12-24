// Видео ведущего: ссылка VK/Rutube сама скачивается на свой сервер, остальное показывается сразу.
import {parseVideo} from './cinema-core.js?v=46';

// Адрес сервера берётся из настроек TURN (это та же машина): домен как есть, IP -> a-b-c-d.sslip.io.
export function mediaServers(urls){
  const out=(urls||[]).map(u=>/^turns?:([\w.-]+)/.exec(u)?.[1]).filter(Boolean)
    .map(h=>'https://'+(/^(\d+\.){3}\d+$/.test(h)?h.replaceAll('.','-')+'.sslip.io':h));
  return [...new Set(out)];
}

export function cleanLink(text){
  const found=/(?:https?:\/\/)?(?:[\w-]+\.)+[a-z]{2,}\/[^\s<>"«»]+/i.exec(String(text))?.[0];
  return found?'https://'+found.replace(/^https?:\/\//i,'').replace(/[.,;!)\]]+$/,''):'';
}
export function mountLibrary({root,auth,turnUrls,play,removed,note,canDelete=async()=>true,ownerSecret=async()=>'',scope='',playlistRoot=null,loadPlaylistConfig=async()=>null,savePlaylistConfig=async()=>{}}){
  const el=(tag,text='',cls='')=>{const n=document.createElement(tag);n.textContent=text;n.className=cls;if(tag==='button')n.type='button';return n};
  const box=el('div','','my-videos'),form=el('form','','cinema-form'),link=el('input'),go=el('button','Смотреть','cinema-primary'),download=el('button','Загрузить с сайта');
  const file=el('input'),upload=el('button','Загрузить своё видео'),info=el('small'),bar=el('progress'),list=el('div','','my-list');
  link.type='text';link.inputMode='url';link.autocomplete='off';link.required=true;link.maxLength=4096;link.placeholder='Ссылка: VK, Rutube, YouTube, MP4';link.setAttribute('aria-label','Ссылка на видео');
  go.type='submit';file.type='file';file.accept='video/mp4,video/webm';file.hidden=true;info.setAttribute('role','status');
  const local=el('div','','cinema-form');local.append(el('span','Свой видеофайл'),upload,file);
  form.append(link,go,download);bar.max=100;bar.hidden=true;box.append(bar,info,form,local,list);root.append(box);
  let base='',timer,alive=true,connecting,deniedServer='',candidate='',streamShown='',busyState=false,prefetching=false,playlistItems=[],playlistConfig={search:false,prefetch:false,url:'',current:'',prepared:null},failedPrefetch=''; const sessionCodes=new Map();
  const codeBox=el('div','','cinema-form'),code=el('input'),connect=el('button','Подключить медиакод'),forget=el('button','Забыть медиакод');
  codeBox.hidden=true;code.type='password';code.placeholder='Медиакод владельца';code.autocomplete='off';code.maxLength=48;code.setAttribute('aria-label','Медиакод владельца');
  codeBox.append(code,connect,forget);box.append(codeBox);
  const storageKey=server=>'tc.media.code:'+auth.currentUser?.uid+':'+server;
  function saved(server){if(sessionCodes.has(server))return sessionCodes.get(server);try{return localStorage.getItem(storageKey(server))||''}catch{return ''}}
  const headers=async server=>{
    let secret=server===deniedServer&&candidate?candidate:sessionCodes.get(server)||'';
    if(!secret&&server==='https://31-56-196-196.sslip.io'&&auth.currentUser?.email==='boxtimur003@gmail.com'&&auth.currentUser.emailVerified){
      const privateCode=await ownerSecret().catch(()=>'');
      if(/^[a-f0-9]{48}$/.test(privateCode)){secret=privateCode;sessionCodes.set(server,secret)}
      else secret=saved(server);
    }
    return {Authorization:secret?'Media '+secret:'Bearer '+await auth.currentUser.getIdToken()};
  };
  const api=async(server,path,method='GET',data)=>{
    const h=await headers(server);if(data)h['Content-Type']='application/json';
    const r=await fetch(server+path,{method,headers:h,body:data&&JSON.stringify(data),redirect:'error',cache:'no-store'});
    let d;try{d=await r.json()}catch{const e=Error('Медиасервер вернул не JSON: '+path);e.status=r.status;throw e}if(!r.ok){const e=Error(d.error||'Запрос не выполнен: '+path);e.status=r.status;throw e}return d;
  };
  const say=t=>{info.textContent=t};
  const problem=e=>say('Ошибка: '+(e.message||'Нет связи с сервером')+(e.status?' (HTTP '+e.status+')':''));
  const busy=b=>{busyState=b;go.disabled=upload.disabled=download.disabled=b;if(!b)bar.hidden=true};
  const mb=n=>Number.isFinite(n)?(n/1024**2).toFixed(1)+' МБ':'неизвестно';
  const step=(text,percent,detail='')=>{bar.hidden=false;bar.value=percent;say(text+' '+Math.round(percent)+'%'+(detail?' · '+detail:''))};
  function draw({files,free,importing}){
    list.replaceChildren();
    for(const f of files){
      const row=el('div','','my-row'),show=el('button','Смотреть','cinema-primary'),del=el('button','Удалить','cinema-danger'),url=base+'/v/'+f.name;
      show.setAttribute('aria-label','Смотреть '+f.title);show.onclick=()=>{if(confirm('Показать «'+f.title+'» всем зрителям этого зала?'))play(url)};
      del.onclick=async()=>{
        del.disabled=true;show.disabled=true;
        try{
          const check=await canDelete(url);
          if(check===false)throw Error('Видео закреплено в зале. Сначала открепите его.');
          const pinned=Array.isArray(check)?check:[];
          if(!confirm('Удалить «'+f.title+'» с сервера?'))return;
          if(pinned.length&&!confirm('Видео закреплено в: '+pinned.join(', ')+'. Открепить его и удалить окончательно?'))return;
          await api(base,'/v/'+f.name,'DELETE');
          try{await removed(url)}catch(e){await load();throw Error('Файл удалён, но не удалось обновить зал: '+e.message)}
          await load();say('Видео удалено с сервера.');
        }catch(e){problem(e)}finally{del.disabled=false;show.disabled=false}
      };
      row.append(el('span',f.title),el('small',Math.round(f.size/1024**2)+' МБ'),show,del);list.append(row);
    }
    codeBox.hidden=true;code.hidden=connect.hidden=true;forget.hidden=false;
    say('Свободно '+(free/1024**3).toFixed(1)+' ГБ');
    if(importing)follow();else void maybePrefetch();
  }
  async function find(){
    for(const server of mediaServers(await turnUrls())){
      try{const data=await api(server,'/list');base=server;return data}catch(e){if((e.status===401||e.status===500||e.status===503)&&!deniedServer)deniedServer=server}
    }
    if(deniedServer){codeBox.hidden=false;code.hidden=connect.hidden=false;forget.hidden=true;throw Error('Введите медиакод владельца для '+new URL(deniedServer).hostname+'.')}
    throw Error('Сервер видео не отвечает. Проверьте настройки TURN и запуск server/media/setup.sh.');
  }
  async function load(){
    try{
      const data=base?await api(base,'/list'):await (connecting??=find().finally(()=>{connecting=null}));
      if(alive)draw(data);
    }catch(e){if(alive)problem(e)}
  }
  connect.onclick=async()=>{
    if(!deniedServer)return;const value=code.value.trim().toLowerCase();if(!/^[a-f0-9]{48}$/.test(value))return say('Неверный формат медиакода.');
    candidate=value;connect.disabled=true;
    try{const data=await api(deniedServer,'/list');base=deniedServer;sessionCodes.set(base,value);try{localStorage.setItem(storageKey(base),value)}catch{} code.value='';draw(data);}
    catch(e){say(e.status===401?'Медиакод не принят.':e.message||'Нет связи с сервером.');}
    finally{candidate='';connect.disabled=false;}
  };
  forget.onclick=()=>{const server=base||deniedServer;if(server){sessionCodes.delete(server);try{localStorage.removeItem(storageKey(server))}catch{}};base='';deniedServer='';code.value='';void load()};
  function follow(){
    clearTimeout(timer);busy(true);
    timer=setTimeout(async()=>{
      try{
        const job=await api(base,'/import');
        if(!alive)return;
        if(job.state==='running'){step(job.stage==='compress'?'Сжимаем':job.stage==='stream'?'Подготавливаем поток':'Скачиваем на сервер',job.percent||0,(job.downloadedBytes?'Скачано '+mb(job.downloadedBytes)+' из '+mb(job.totalBytes)+' · ':'')+'Свободно '+mb(job.freeBytes));if(job.purpose!=='prefetch'&&(!job.scope||job.scope===scope)&&job.streamReady&&job.streamFile&&streamShown!==job.streamFile.name){streamShown=job.streamFile.name;play(base+'/v/'+streamShown)}return follow()}
        busy(false);
        if(job.state==='done'){
          if(!job.scope||job.scope===scope){
            if(job.purpose==='prefetch'&&playlistConfig.prefetch){playlistConfig.prepared={source:job.source,file:job.file.name,title:job.file.title||'Следующее видео'};await persistPlaylist();drawPlaylist();say('Следующее видео готово.')}
            else if(job.purpose!=='prefetch'){link.value='';if(streamShown!==job.file.name)play(base+'/v/'+job.file.name);streamShown='';}
          }
          await load()
        }else{if(job.purpose==='prefetch')failedPrefetch=job.source||'';say(job.error||'Загрузка прервалась.')}
      }catch(e){if(alive){busy(false);problem(e)}}
    },1500);
  }
  form.onsubmit=e=>{
    e.preventDefault();
    const url=cleanLink(link.value),video=parseVideo(url);
    if(!video)return say('Вставьте поддерживаемую ссылку.');
    if(confirm('Показать видео по этой ссылке всем зрителям зала?')){link.value='';play(url);void pickedSource(url)}
  };
  download.onclick=async()=>{
    const url=cleanLink(link.value),video=parseVideo(url);
    if(!video||!['vk','rutube','youtube'].includes(video.kind))return say('Для загрузки по ссылке выберите VK, Rutube или YouTube.');
    busy(true);step('Получаем сведения о видео',0);
    try{if(!base)await find();const estimate=await api(base,'/inspect','POST',{url});
      const details=estimate.title+'\nРазмер: '+mb(estimate.estimatedBytes)+' (оценка)\nСвободно: '+mb(estimate.freeBytes);
      if(estimate.estimatedBytes&&estimate.estimatedBytes>estimate.availableBytes)throw Error('Недостаточно места. '+details);
      if(!confirm('Скачать это видео на медиасервер?\n'+details+'\nЗагружайте только ролики, которые разрешено сохранять.')){busy(false);return say('Загрузка отменена.')}
      streamShown='';await api(base,'/import','POST',{url,scope,progressive:true,estimate:{title:estimate.title,estimatedBytes:estimate.estimatedBytes}});void pickedSource(url);follow()}
    catch(err){busy(false);problem(err)}
  };
  upload.onclick=()=>file.click();
  file.onchange=async()=>{
    const f=file.files[0];file.value='';if(!f)return;
    if(!confirm('Загрузить «'+f.name+'» на сервер?'))return;
    busy(true);step('Подключаемся',0);
    try{
      if(!base)await find();
      const h=await headers(base),xhr=new XMLHttpRequest();
      xhr.open('PUT',base+'/upload?title='+encodeURIComponent(f.name)+'&scope='+encodeURIComponent(scope));xhr.setRequestHeader('Authorization',h.Authorization);
      xhr.upload.onprogress=e=>step('Загружаем, не закрывайте:',e.lengthComputable?e.loaded/e.total*100:0,'Отправлено '+mb(e.loaded)+' из '+mb(f.size));
      xhr.onloadend=async()=>{
        if(!alive)return;
        if(xhr.status===202)return follow();
        busy(false);
        let message='Загрузка прервалась.';try{message=JSON.parse(xhr.responseText).error||message}catch{}say(message+' (HTTP '+xhr.status+')');
      };
      xhr.send(f);
    }catch(e){busy(false);problem(e)}
  };
  // Per-room playlist panel, shared by browser, desktop and Android.
  let panel=null,searchToggle=null,nextToggle=null,playlistInput=null,playlistList=null,playlistStatus=null,preparedButton=null;
  const vkId=url=>String(url||'').match(/(?:video|clip)(-?\d+_\d+)/)?.[1]||'';
  const playlistURL=url=>{try{const u=new URL(url);if(!['vk.com','vk.ru','vkvideo.ru','vkvideo.com'].includes(u.hostname.replace(/^(www|m)\./,'')))return '';const m=(u.searchParams.get('z')||u.pathname).match(/(?:^|\/)(?:video\/playlist\/|playlist\/|video_album)(-?\d+)_(-?\d+)(?:\/|\?|$)/);return m?'https://vkvideo.ru/playlist/'+m[1]+'_'+m[2]:''}catch{return ''}};
  const same=(a,b)=>a===b||!!vkId(a)&&vkId(a)===vkId(b);
  const persistPlaylist=()=>savePlaylistConfig({...playlistConfig}).catch(e=>{if(playlistStatus)playlistStatus.textContent='Не удалось сохранить настройки: '+e.message});
  function drawPlaylist(){
    if(!panel||!alive)return;
    searchToggle.checked=!!playlistConfig.search;nextToggle.checked=!!playlistConfig.prefetch;playlistInput.value=playlistConfig.url||'';
    playlistList.replaceChildren();
    for(const item of playlistItems){const b=el('button',item.title+(same(item.url,playlistConfig.current)?' ✓':''));b.onclick=()=>{link.value=item.url;link.focus();playlistStatus.textContent='Выберите «Смотреть» или «Загрузить с сайта» в форме видео.'};playlistList.append(b)}
    preparedButton.hidden=!playlistConfig.prepared;preparedButton.textContent=playlistConfig.prepared?'Смотреть следующее: '+playlistConfig.prepared.title:'';
  }
  async function searchPlaylist(url){
    const normalized=playlistURL(url);if(!normalized)throw Error('Нужна ссылка на плейлист VK.');
    if(!base)await find();
    const data=await api(base,'/playlist','POST',{url:normalized});if(!alive)return;
    playlistItems=data.items||[];playlistConfig.url=normalized;await persistPlaylist();drawPlaylist();playlistStatus.textContent=data.title+' · '+playlistItems.length+' видео';
    void maybePrefetch();
  }
  async function pickedSource(url){
    if(!panel)return;
    if(vkId(url)){playlistConfig.current=url;playlistConfig.prepared=null;failedPrefetch='';await persistPlaylist();drawPlaylist();
      const p=playlistURL(url);
      if(playlistConfig.search&&p&&p!==playlistConfig.url){try{await searchPlaylist(p)}catch(e){playlistStatus.textContent=e.message}}
      else void maybePrefetch();
    }
  }
  async function maybePrefetch(){
    if(!panel||!alive||!playlistConfig.prefetch||busyState||prefetching||playlistConfig.prepared||!base)return;
    const at=playlistItems.findIndex(x=>same(x.url,playlistConfig.current)),next=at>=0?playlistItems[at+1]:null;
    if(!next||same(next.url,failedPrefetch))return;
    prefetching=true;busy(true);
    try{
      const meta=await api(base,'/inspect','POST',{url:next.url});if(!alive||!playlistConfig.prefetch){busy(false);return}
      if(meta.estimatedBytes&&meta.estimatedBytes>meta.availableBytes)throw Error('Недостаточно места для следующего видео.');
      await api(base,'/import','POST',{url:next.url,scope,purpose:'prefetch',progressive:false,estimate:{title:meta.title,estimatedBytes:meta.estimatedBytes}});
      playlistStatus.textContent='Загружаем следующее: '+next.title;follow()
    }catch(e){failedPrefetch=next.url;busy(false);playlistStatus.textContent='Следующее видео: '+e.message}
    finally{prefetching=false}
  }
  if(playlistRoot){
    panel=el('section','','hall');const heading=el('strong','Плейлисты VK');
    const toggle=(title)=>{const label=el('label','','setting-switch'),input=el('input');input.type='checkbox';input.setAttribute('role','switch');label.append(el('span',title,'setting-switch-label'),input);return [label,input]};
    const [searchLabel,st]=toggle('Автоматически находить плейлист'),[nextLabel,nt]=toggle('Автоматически загружать следующее видео');searchToggle=st;nextToggle=nt;
    playlistInput=el('input');playlistInput.placeholder='Ссылка на плейлист VK';playlistInput.setAttribute('aria-label','Ссылка на плейлист VK');
    const search=el('button','Найти плейлист'),line=el('div','','cinema-form');line.append(playlistInput,search);
    playlistList=el('div','','hall-cards');playlistStatus=el('small');preparedButton=el('button','Смотреть следующее','cinema-primary');preparedButton.hidden=true;
    panel.append(heading,searchLabel,nextLabel,line,playlistStatus,preparedButton,playlistList);playlistRoot.append(panel);
    search.onclick=async()=>{search.disabled=true;try{await searchPlaylist(playlistInput.value)}catch(e){playlistStatus.textContent=e.message}finally{search.disabled=false}};
    searchToggle.onchange=()=>{playlistConfig.search=searchToggle.checked;void persistPlaylist();if(playlistConfig.search&&playlistConfig.url)void searchPlaylist(playlistConfig.url).catch(e=>playlistStatus.textContent=e.message)};
    nextToggle.onchange=()=>{playlistConfig.prefetch=nextToggle.checked;failedPrefetch='';void persistPlaylist();void maybePrefetch()};
    preparedButton.onclick=()=>{const p=playlistConfig.prepared;if(!p||!confirm('Показать следующее видео всем зрителям?'))return;play(base+'/v/'+p.file);playlistConfig.current=p.source;playlistConfig.prepared=null;void persistPlaylist();drawPlaylist();void maybePrefetch()};
    void loadPlaylistConfig().then(async cfg=>{if(!alive)return;if(cfg&&typeof cfg==='object')playlistConfig={...playlistConfig,...cfg};drawPlaylist();if(playlistConfig.url&&(playlistConfig.search||playlistConfig.prefetch))await searchPlaylist(playlistConfig.url)}).catch(e=>{if(alive)playlistStatus.textContent=e.message});
  }
  void load();
  return()=>{alive=false;clearTimeout(timer);box.remove();panel?.remove()};
}
