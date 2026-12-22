// «Мои видео»: свои файлы на своём сервере. Только для ведущего.
export function mountLibrary({root,auth,play,note}){
  const el=(tag,text='',cls='')=>{const n=document.createElement(tag);n.textContent=text;n.className=cls;if(tag==='button')n.type='button';return n};
  let base='';try{base=localStorage.getItem('tc.media')||''}catch{}
  const box=el('details','','my-videos'),address=el('input'),file=el('input'),bar=el('progress'),info=el('small'),list=el('div','','my-list');
  address.placeholder='Адрес сервера: https://…';address.value=base;address.setAttribute('aria-label','Адрес сервера видео');
  file.type='file';file.accept='video/mp4,video/webm';file.setAttribute('aria-label','Загрузить видео');bar.hidden=true;bar.max=1;
  const form=el('form','','cinema-form'),link=el('input'),save=el('button','Сохранить на сервер','cinema-primary'),status=el('small');
  link.type='url';link.required=true;link.maxLength=4096;link.placeholder='Ссылка на VK Видео или Rutube';
  link.setAttribute('aria-label',link.placeholder);link.autocomplete='off';link.style.flexBasis='230px';
  save.type='submit';status.setAttribute('role','status');status.hidden=true;
  form.append(link,save);
  box.append(el('summary','📁 Мои видео на сервере'),address,form,status,file,bar,info,list);root.append(box);
  const token=()=>auth.currentUser.getIdToken();
  const api=async(path,method='GET',data)=>{
    const endpoint=base+path,headers={Authorization:'Bearer '+await token()};
    if(data)headers['Content-Type']='application/json';
    const r=await fetch(endpoint,{method,headers,body:JSON.stringify(data),redirect:'error',cache:'no-store'});
    if(path==='/import'&&r.status===404)throw Error('Обновите медиасервер для загрузки по ссылке.');
    const d=await r.json();
    if(!r.ok)throw Error(d.error);return d;
  };
  let polling,version=0,sending=false;
  function showImport(message,busy=false){
    clearTimeout(polling);
    status.hidden=!message;status.textContent=message;
    link.disabled=save.disabled=busy;
    file.disabled=busy||!bar.hidden;
  }
  function follow(current){
    showImport('Сервер скачивает видео. Вкладку можно закрыть.',true);
    if(!box.open)return;
    polling=setTimeout(async()=>{
      try{
        const job=await api('/import');
        if(current!==version)return;
        if(job.state==='running')return follow(current);
        if(job.state==='done'){
          link.value='';
          showImport('Сохранено на сервере: '+job.file.title);
        }else showImport(job.error||'Загрузка прервалась. Попробуйте ещё раз.');
        await load();
      }catch{
        if(current===version)showImport('Не удалось проверить загрузку. Откройте раздел ещё раз.');
      }
    },4000);
  }
  form.onsubmit=async e=>{
    e.preventDefault();
    if(save.disabled)return;
    if(!base||address.value.trim().replace(/\/+$/,'')!==base)return showImport('Укажите HTTPS-адрес своего сервера.');
    const current=++version;
    sending=true;showImport('Отправляем ссылку на сервер…',true);
    try{
      await api('/import','POST',{url:link.value.trim()});
      if(current===version)follow(current);
    }catch(e){if(current===version)showImport(e instanceof TypeError?'Нет связи с медиасервером.':e.message)}
    finally{if(current===version)sending=false}
  };
  async function load(){
    if(!base){info.textContent='Укажите адрес своего сервера.';return}
    try{
      const current=version,server=base;
      const {files,free,importing}=await api('/list');
      if(server!==base)return;
      if(current===version&&!sending&&(importing||save.disabled))follow(current);
      info.textContent='Свободно на сервере: '+(free/1024**3).toFixed(1)+' ГБ';list.replaceChildren();
      for(const f of files){
        const row=el('div','','friend'),show=el('button','▶ Смотреть','cinema-primary'),remove=el('button','Удалить','cinema-danger');
        show.onclick=()=>play(base+'/v/'+f.name);
        remove.onclick=async()=>{if(!confirm('Удалить «'+f.title+'» с сервера?'))return;try{await api('/v/'+f.name,'DELETE');await load()}catch(e){note(e.message)}};
        row.append(el('span',f.title+' · '+Math.round(f.size/1024**2)+' МБ'),show,remove);list.append(row);
      }
    }catch{info.textContent='Сервер не отвечает или нет доступа.'}
  }
  address.onchange=()=>{
    const v=address.value.trim().replace(/\/+$/,'');
    if(v&&!/^https:\/\/[\w.-]+$/.test(v)){info.textContent='Нужен адрес вида https://домен';return}
    version++;sending=false;showImport('');list.replaceChildren();
    base=v;try{localStorage.setItem('tc.media',v)}catch{}void load();
  };
  box.ontoggle=()=>{if(box.open)void load();else clearTimeout(polling)};
  file.onchange=async()=>{
    const f=file.files[0];if(!f||!base)return;
    const xhr=new XMLHttpRequest();
    xhr.open('PUT',base+'/upload?title='+encodeURIComponent(f.name));xhr.setRequestHeader('Authorization','Bearer '+await token());
    xhr.upload.onprogress=e=>{bar.value=e.loaded/e.total;info.textContent='Загрузка: '+Math.round(bar.value*100)+'%. Не закрывайте страницу.'};
    xhr.onloadend=async()=>{
      bar.hidden=true;file.disabled=save.disabled;file.value='';
      if(xhr.status===200)return load();
      let message='Загрузка прервалась.';try{message=JSON.parse(xhr.responseText).error}catch{}info.textContent=message;
    };
    bar.hidden=false;file.disabled=true;xhr.send(f);
  };
}
