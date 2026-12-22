// Видео ведущего: ссылка VK/Rutube сама скачивается на свой сервер, остальное показывается сразу.
import {parseVideo} from './cinema-core.js';

// Адрес сервера берётся из настроек TURN (это та же машина): домен как есть, IP -> a-b-c-d.sslip.io.
export function mediaServers(urls){
  const out=(urls||[]).map(u=>/^turns?:([\w.-]+)/.exec(u)?.[1]).filter(Boolean)
    .map(h=>'https://'+(/^(\d+\.){3}\d+$/.test(h)?h.replaceAll('.','-')+'.sslip.io':h));
  return [...new Set(out)];
}

// Из «Поделиться» приходит текст со ссылкой, а иногда адрес без https://.
export function cleanLink(text){
  const found=/(?:https?:\/\/)?(?:[\w-]+\.)+[a-z]{2,}\/[^\s<>"«»]+/i.exec(String(text))?.[0];
  return found?'https://'+found.replace(/^https?:\/\//i,'').replace(/[.,;!)\]]+$/,''):'';
}

export function mountLibrary({root,auth,turnUrls,play,removed,note}){
  const el=(tag,text='',cls='')=>{const n=document.createElement(tag);n.textContent=text;n.className=cls;if(tag==='button')n.type='button';return n};
  const box=el('div','','my-videos'),form=el('form','','cinema-form'),link=el('input'),go=el('button','Смотреть','cinema-primary');
  const file=el('input'),upload=el('button','Загрузить файл'),info=el('small'),bar=el('progress'),list=el('div','','my-list');
  link.type='text';link.inputMode='url';link.autocomplete='off';link.required=true;link.maxLength=4096;link.placeholder='Ссылка: VK, Rutube, YouTube, MP4';link.setAttribute('aria-label','Ссылка на видео');
  go.type='submit';file.type='file';file.accept='video/mp4,video/webm';file.hidden=true;info.setAttribute('role','status');
  form.append(link,go,upload,file);bar.max=100;bar.hidden=true;box.append(form,bar,info,list);root.append(box);
  let base='',timer,alive=true,connecting;
  const headers=async()=>({Authorization:'Bearer '+await auth.currentUser.getIdToken()});
  const api=async(server,path,method='GET',data)=>{
    const h=await headers();if(data)h['Content-Type']='application/json';
    const r=await fetch(server+path,{method,headers:h,body:data&&JSON.stringify(data),redirect:'error',cache:'no-store'});
    const d=await r.json();if(!r.ok)throw Error(d.error);return d;
  };
  const say=t=>{info.textContent=t};
  const problem=e=>say(!e.message||e instanceof TypeError||e instanceof SyntaxError?'Нет связи с сервером.':e.message);
  const busy=b=>{go.disabled=upload.disabled=b;if(!b)bar.hidden=true};
  const step=(text,percent)=>{bar.hidden=false;bar.value=percent;say(text+' '+Math.round(percent)+'%')};
  function draw({files,free,importing}){
    list.replaceChildren();
    for(const f of files){
      const row=el('div','','my-row'),show=el('button','▶'),del=el('button','Удалить','cinema-danger'),url=base+'/v/'+f.name;
      show.setAttribute('aria-label','Смотреть '+f.title);show.onclick=()=>play(url);
      del.onclick=async()=>{
        if(!confirm('Удалить «'+f.title+'» с сервера?'))return;
        del.disabled=true;
        try{await api(base,'/v/'+f.name,'DELETE');removed(url);await load()}catch(e){del.disabled=false;problem(e)}
      };
      row.append(show,el('span',f.title),el('small',Math.round(f.size/1024**2)+' МБ'),del);list.append(row);
    }
    say('Свободно '+(free/1024**3).toFixed(1)+' ГБ');
    if(importing)follow();
  }
  async function find(){
    for(const server of mediaServers(await turnUrls())){
      try{const data=await api(server,'/list');base=server;return data}catch{}
    }
    throw Error('Сервер видео не отвечает. Проверьте настройки TURN и запуск server/media/setup.sh.');
  }
  async function load(){
    try{
      const data=base?await api(base,'/list'):await (connecting??=find().finally(()=>{connecting=null}));
      if(alive)draw(data);
    }catch(e){if(alive)problem(e)}
  }
  function follow(){
    clearTimeout(timer);busy(true);
    timer=setTimeout(async()=>{
      try{
        const job=await api(base,'/import');
        if(!alive)return;
        if(job.state==='running'){step(job.stage==='compress'?'Сжимаем':'Скачиваем на сервер',job.percent||0);return follow()}
        busy(false);
        if(job.state==='done'){link.value='';play(base+'/v/'+job.file.name);await load()}
        else say(job.error||'Загрузка прервалась.');
      }catch(e){if(alive){busy(false);problem(e)}}
    },1500);
  }
  form.onsubmit=async e=>{
    e.preventDefault();
    const url=cleanLink(link.value),video=parseVideo(url);
    if(!video)return say('Не похоже на ссылку на видео. Подходят VK, Rutube, YouTube и MP4.');
    if(video.kind!=='vk'&&video.kind!=='rutube'){link.value='';return play(url)}
    busy(true);bar.hidden=false;bar.removeAttribute('value');say('Подключаемся к серверу…');
    try{
      if(!base)await find();
      await api(base,'/import','POST',{url});follow();
    }catch(err){busy(false);problem(err)}
  };
  upload.onclick=()=>file.click();
  file.onchange=async()=>{
    const f=file.files[0];file.value='';if(!f)return;
    busy(true);
    try{
      if(!base)await find();
      const h=await headers(),xhr=new XMLHttpRequest();
      xhr.open('PUT',base+'/upload?title='+encodeURIComponent(f.name));xhr.setRequestHeader('Authorization',h.Authorization);
      xhr.upload.onprogress=e=>step('Загружаем, не закрывайте:',e.loaded/e.total*100);
      xhr.onloadend=async()=>{
        if(!alive)return;
        if(xhr.status===202)return follow();
        busy(false);
        let message='Загрузка прервалась.';try{message=JSON.parse(xhr.responseText).error}catch{}say(message);
      };
      xhr.send(f);
    }catch(e){busy(false);problem(e)}
  };
  void load();
  return()=>{alive=false;clearTimeout(timer);box.remove()};
}
