const DB='https://launcher-timor-default-rtdb.asia-southeast1.firebasedatabase.app';
const FS='https://firestore.googleapis.com/v1/projects/launcher-timor/databases/(default)/documents';
window.tcGate=async(user)=>{
  document.getElementById('gate')?.remove();
  if(!user)return;
  const call=async(url,opt)=>fetch(url,opt);
  const rt=async(path,opt)=>call(`${DB}/${path}.json?auth=${await user.getIdToken()}`,opt);
  const fs=async(path,data)=>call(`${FS}/${path}`,{method:'PATCH',headers:{Authorization:`Bearer ${await user.getIdToken()}`},
    body:JSON.stringify({fields:Object.fromEntries(Object.entries(data).map(([k,v])=>[k,typeof v==='boolean'?{booleanValue:v}:{stringValue:v}]))})});
  const el=document.createElement('div');el.id='gate';
  const show=(css,html)=>{el.style.cssText='position:fixed;z-index:99999;display:grid;gap:10px;color:#fff;'+css;el.innerHTML=html+'<input maxlength="20"><button>OK</button><small></small>';document.body.appendChild(el)};
  const q=s=>el.querySelector(s);
  if(user.email==='boxtimur003@gmail.com'&&user.emailVerified){
    show('left:8px;bottom:8px','<small>ПИН для входа (пусто = выключить)</small>');
    q('button').onclick=async()=>{
      const pin=q('input').value,on=!!pin;
      if(on&&pin.length<6)return q('small:last-child').textContent='Минимум 6 символов';
      const r=[await fs('gate/main',on?{on,pin}:{on})];
      if(on)r.push(await rt('gate/pin',{method:'PUT',body:JSON.stringify(pin)}));
      r.push(await rt('gate/on',{method:'PUT',body:String(on)}));
      q('small:last-child').textContent=r.every(x=>x.ok)?'Сохранено':'Не сохранилось: загрузите правила';
    };
    return;
  }
  const on=await rt('gate/on');
  if(!on.ok||await on.json()!==true||(await rt('gate/probe')).ok)return;
  show('inset:0;place-content:center;background:#1a1f3c;text-align:center','<b>Введите ПИН-код админа</b>');
  q('input').type='password';
  q('button').onclick=async()=>{
    const pin=q('input').value;
    const ok=(await rt('gate/ok/'+user.uid,{method:'PUT',body:JSON.stringify(pin)})).ok&&(await fs('gateOk/'+user.uid,{pin})).ok;
    if(ok)location.reload();else q('small').textContent='Неверный ПИН-код';
  };
};
if(!location.pathname.endsWith('watch.html'))addEventListener('DOMContentLoaded',()=>{const a=document.createElement('a');a.href='./watch.html';a.textContent='🎬';a.title='Кинозал';a.style.cssText='position:fixed;right:10px;top:60px;z-index:9000;font-size:24px;text-decoration:none';document.body.append(a)});
