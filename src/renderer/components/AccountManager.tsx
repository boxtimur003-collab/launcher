import { useState } from 'react';
import { RefreshCw, Search, Trash2, Users } from 'lucide-react';
import * as D from 'firebase/database';
import { auth,rtdb } from '../social/firebase';
import { accountCall, type AdminAccount } from '../../../web/assets/accounts.js';
import './accounts.css';

export function AccountManager(): JSX.Element | null {
  const [accounts,setAccounts]=useState<AdminAccount[]>([]),[next,setNext]=useState<string|null>(null),[filter,setFilter]=useState('');
  const [busy,setBusy]=useState(false),[loaded,setLoaded]=useState(false),[note,setNote]=useState(''),[target,setTarget]=useState<AdminAccount|null>(null);
  const [confirm,setConfirm]=useState('');
  const user=auth.currentUser;
  if(!user||!user.emailVerified||user.email?.toLowerCase()!=='boxtimur003@gmail.com')return null;
  const load=async(more=false):Promise<void>=>{
    setBusy(true);setNote('');
    try {const r=await accountCall(user,{action:'list',pageToken:more?next:null},D,rtdb);setAccounts(old=>more?[...old,...r.accounts.filter(a=>!old.some(x=>x.uid===a.uid))]:r.accounts);setNext(r.nextPageToken);setLoaded(true)}
    catch(e){setNote((e as Error).message)}finally{setBusy(false)}
  };
  const remove=async():Promise<void>=>{
    if(!target||confirm!=='УДАЛИТЬ'||target.protected)return;setBusy(true);setNote('');
    try{const r=await accountCall(user,{action:'delete',uid:target.uid,confirmUid:target.uid},D,rtdb);if(!r.deleted)throw Error('Удаление не подтверждено сервером.');
      setAccounts(a=>a.filter(x=>x.uid!==target.uid));setTarget(null);setConfirm('');setNote('Аккаунт удалён.')}
    catch(e){setNote((e as Error).message)}finally{setBusy(false)}
  };
  const visible=accounts.filter(a=>(a.name+' '+a.email+' '+a.uid).toLowerCase().includes(filter.toLowerCase()));
  return <section className="account-panel">
    <div className="account-head"><b><Users size={18}/> Аккаунты</b><button type="button" disabled={busy} onClick={()=>void load()}><RefreshCw size={17}/> {loaded?'Обновить':'Загрузить'}</button></div>
    <p>Удаление навсегда отключает учётную запись и профиль. История чужих чатов сохраняется.</p>
    {loaded&&<><label className="account-search"><Search size={16}/><input aria-label="Поиск аккаунта" placeholder="Поиск по нику, почте или UID" value={filter} onChange={e=>setFilter(e.target.value)}/></label>
      <small>Загружено: {accounts.length}{next?' · есть ещё':''}</small>
      <div className="account-list">{visible.map(a=><div className="account-row" key={a.uid}><div><b>{a.name||a.email||'Гость'}</b><small>{a.email||a.provider} · {a.disabled?'Отключён':a.verified?'Подтверждён':'Не подтверждён'}</small><small title={a.uid}>{a.uid}</small></div>
      {a.protected?<small>Владелец</small>:<button type="button" className="account-delete" aria-label={'Удалить '+(a.name||a.email||a.uid)} disabled={busy} onClick={()=>{setTarget(a);setConfirm('')}}><Trash2 size={17}/></button>}</div>)}
      {!visible.length&&<p>Аккаунты не найдены.</p>}</div>
      {next&&<button type="button" disabled={busy} onClick={()=>void load(true)}>Загрузить ещё</button>}
    </>}
    {target&&<div className="account-confirm" role="dialog" aria-label="Подтверждение удаления"><b>Удалить {target.name||target.email||target.uid} навсегда?</b><p>Введите УДАЛИТЬ для подтверждения.</p><input aria-label="Подтверждение" value={confirm} onChange={e=>setConfirm(e.target.value)}/>
      <div className="account-head"><button type="button" disabled={busy} onClick={()=>setTarget(null)}>Отмена</button><button type="button" className="account-delete" disabled={busy||confirm!=='УДАЛИТЬ'} onClick={()=>void remove()}>Удалить навсегда</button></div></div>}
    {busy&&<p role="status">Выполняется запрос…</p>}{note&&<p role="status">{note}</p>}
  </section>;
}
