// Общая проверка доступа для сайта и кинозала. Разрешение только после обеих баз.
const DB='https://launcher-timor-default-rtdb.asia-southeast1.firebasedatabase.app';
const FS='https://firestore.googleapis.com/v1/projects/launcher-timor/databases/(default)/documents';
let cancelGate;
window.tcGate=(user,signOut)=>{
  cancelGate?.();
  document.getElementById('gate')?.remove();
  delete window.tcPinSave;
  delete window.tcPinStatus;
  if(!user)return Promise.resolve(true);
  const valid=pin=>pin.length>=6&&pin.length<=20;
  const call=async(url,opt={})=>{
    const ctrl=new AbortController(),timer=setTimeout(()=>ctrl.abort(),8000);
    try{return await fetch(url,{...opt,signal:ctrl.signal})}finally{clearTimeout(timer)}
  };
  const rt=async(path,opt)=>call(`${DB}/${path}.json?auth=${await user.getIdToken()}`,opt);
  const fs=async(path,data)=>call(`${FS}/${path}`,{
    method:data?'PATCH':'GET',
    headers:{Authorization:`Bearer ${await user.getIdToken()}`,'Content-Type':'application/json'},
    ...(data?{body:JSON.stringify({fields:Object.fromEntries(Object.entries(data).map(([k,v])=>[k,typeof v==='boolean'?{booleanValue:v}:{stringValue:v}]))})}:{})
  });
  if(user.email==='boxtimur003@gmail.com'&&user.emailVerified){
    window.tcPinStatus=async()=>{
      const [r,f]=await Promise.all([rt('gate/on'),fs('gate/main')]);
      if(!r.ok||(!f.ok&&f.status!==404))throw Error('Не удалось проверить статус');
      const on=await r.json()===true,cloud=f.ok&&(await f.json()).fields?.on?.booleanValue===true;
      if(on!==cloud)throw Error('Настройки баз отличаются. Смените код или отключите проверку.');
      return on;
    };
    window.tcPinSave=async(pin,on=true)=>{
      if(on&&!valid(pin))throw Error('Введите от 6 до 20 символов.');
      const data=on?{on,pin}:{on};
      const a=await fs('gate/main',data);
      if(!a.ok)throw Error('Не удалось сохранить в Firestore. Проверьте правила.');
      const b=await rt('gate',{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
      if(!b.ok)throw Error('Не удалось сохранить в Realtime Database. Проверьте правила и повторите.');
      return on?'ПИН сохранён.':'Проверка ПИН-кода отключена.';
    };
    return Promise.resolve(true);
  }
  return new Promise(resolve=>{
    let active=true,busy=false;
    const el=document.createElement('div');
    el.id='gate';el.className='pin-gate';
    el.innerHTML='<form class="pin-card"><span class="pin-icon" aria-hidden="true">🔒</span><h1></h1><p></p><label class="pin-label" hidden>ПИН-код<span class="pin-input"><input type="password" maxlength="20" autocomplete="off" autocapitalize="none" spellcheck="false"><button class="pin-eye" type="button" aria-label="Показать код">Показать</button></span></label><button class="pin-primary" type="submit" hidden>Войти</button><button class="pin-primary pin-retry" type="button" hidden>Повторить</button><p class="pin-error" role="alert" hidden></p><button class="pin-secondary" type="button">Выйти из аккаунта</button></form>';
    document.body.append(el);
    const q=s=>el.querySelector(s),input=q('input'),submit=q('[type=submit]'),err=q('.pin-error'),retry=q('.pin-retry'),label=q('label'),form=q('form');
    const finish=ok=>{if(!active)return;active=false;el.remove();resolve(ok)};
    cancelGate=()=>finish(false);
    const message=text=>{err.hidden=!text;err.textContent=text};
    const view=mode=>{
      if(!active)return;
      label.hidden=submit.hidden=mode!=='locked';
      retry.hidden=mode!=='error';
      q('h1').textContent=mode==='locked'?'Введите ПИН-код':mode==='error'?'Нет связи':'Проверяем доступ';
      q('.pin-card > p').textContent=mode==='locked'?'Код доступа можно получить у администратора.':mode==='error'?'Проверьте интернет и повторите попытку.':'Подключаемся к серверу…';
      if(mode==='locked'){submit.disabled=!valid(input.value);input.focus()}
    };
    const isDenied=r=>r.status===401||r.status===403;
    const check=async()=>{
      if(!active)return;
      view('checking');message('');
      try{
        const [a,b]=await Promise.all([rt('gate/probe'),fs('users/'+user.uid)]);
        if(!active)return;
        if((!a.ok&&!isDenied(a))||(!b.ok&&b.status!==404&&!isDenied(b)))return view('error');
        if(isDenied(a)||isDenied(b))return view('locked');
        finish(true);
      }catch{view('error')}
    };
    input.addEventListener('input',()=>{submit.disabled=busy||!valid(input.value);message('')});
    q('.pin-eye').onclick=()=>{
      const show=input.type==='password';
      input.type=show?'text':'password';
      q('.pin-eye').textContent=show?'Скрыть':'Показать';
      q('.pin-eye').setAttribute('aria-label',show?'Скрыть код':'Показать код');
    };
    retry.onclick=check;
    q('.pin-secondary').onclick=async()=>{
      try{await signOut?.();finish(false)}catch{message('Не удалось выйти из аккаунта.')}
    };
    form.onsubmit=async e=>{
      e.preventDefault();
      if(busy||submit.hidden||!valid(input.value))return;
      busy=true;input.disabled=submit.disabled=true;submit.textContent='Проверяем…';message('');
      const pin=input.value;
      try{
        const a=await rt('gate/ok/'+user.uid,{method:'PUT',body:JSON.stringify(pin)});
        if(!a.ok)throw Error(isDenied(a)?'Неверный ПИН-код или код был изменён.':'Нет связи с Firebase.');
        const b=await fs('gateOk/'+user.uid,{pin});
        if(!b.ok)throw Error(isDenied(b)?'Неверный ПИН-код или код был изменён.':'Нет связи с Firebase.');
        input.value='';finish(true);
      }catch(e){if(active)message(e.name==='AbortError'?'Нет связи с Firebase. Попробуйте ещё раз.':e.message||'Не удалось проверить код.')}
      finally{busy=false;input.disabled=false;submit.disabled=!valid(input.value);submit.textContent='Войти'}
    };
    void check();
  });
};
