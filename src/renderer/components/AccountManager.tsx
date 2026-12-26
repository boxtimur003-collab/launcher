import { useEffect, useRef, useState } from 'react';
import { onIdTokenChanged } from 'firebase/auth';
import { RefreshCw, Search, Trash2, Users, ExternalLink } from 'lucide-react';
import * as D from 'firebase/database';
import { auth,rtdb } from '../social/firebase';
import { accountCall,accountErrorMessage,isAccountOwner,type AdminAccount } from '../../../web/assets/accounts.js';
import { ordinaryMediaTargetEligible } from '../../../web/assets/ordinary-media-admin.mjs';
import { MediaAdminStatus } from './MediaAdminStatus';
import './accounts.css';

const ACCOUNTS_URL='https://timurcall.web.app/?settings=accounts';
type Props={openWebsite?:()=>Promise<void>};
export function AccountManager({openWebsite}:Props): JSX.Element | null {
  const [accounts,setAccounts]=useState<AdminAccount[]>([]),[next,setNext]=useState<string|null>(null),[filter,setFilter]=useState('');
  const [busy,setBusy]=useState<'list'|'delete'|null>(null),[loaded,setLoaded]=useState(false),[note,setNote]=useState(''),[target,setTarget]=useState<AdminAccount|null>(null);
  const [confirm,setConfirm]=useState(''),[fallback,setFallback]=useState(false),[error,setError]=useState(false);
  const [user,setUser]=useState(auth.currentUser);
  const [mediaTargetUid,setMediaTargetUid]=useState<string|null>(null);
  const actor=useRef(auth.currentUser?.uid);
  const operation=useRef(false);
  useEffect(()=>onIdTokenChanged(auth,current=>{
    const uid=isAccountOwner(current)?current.uid:undefined;
    if(actor.current!==uid){actor.current=uid;setAccounts([]);setNext(null);setLoaded(false);setFilter('');setTarget(null);setMediaTargetUid(null);setConfirm('');setNote('');setFallback(false);}
    setUser(current);
  }),[]);
  if(!isAccountOwner(user))return null;
  const stillOwner=()=>isAccountOwner(auth.currentUser)&&auth.currentUser.uid===user.uid;
  const load=async(more=false):Promise<void>=>{
    if(operation.current||!stillOwner())return;operation.current=true;setMediaTargetUid(null);setBusy('list');setNote('');setError(false);setFallback(false);
    try {
      const r=await accountCall(user,{action:'list',pageToken:more?next:null},D,rtdb);
      if(!stillOwner())return;
      setAccounts(old=>more?[...old,...r.accounts.filter(a=>!old.some(x=>x.uid===a.uid))]:r.accounts);setNext(r.nextPageToken);setLoaded(true);
    }catch(e){if(stillOwner()){setError(true);setNote(accountErrorMessage(e));setFallback(true);}}
    finally{operation.current=false;setBusy(null);}
  };
  const remove=async():Promise<void>=>{
    if(operation.current||!stillOwner()||!target||confirm!=='УДАЛИТЬ'||target.protected)return;operation.current=true;setBusy('delete');setNote('');setError(false);
    try{const r=await accountCall(user,{action:'delete',uid:target.uid,confirmUid:target.uid},D,rtdb);
      if(!r.deleted||r.uid!==target.uid)throw Error('Удаление не подтверждено сервером.');
      if(stillOwner()){setAccounts(a=>a.filter(x=>x.uid!==target.uid));setTarget(null);setConfirm('');setNote('Аккаунт удалён.');}
    }catch(e){if(stillOwner()){setError(true);setNote(accountErrorMessage(e,'delete'));setTarget(null);setConfirm('');setAccounts([]);setNext(null);setLoaded(false);}}
    finally{operation.current=false;setBusy(null);}
  };
  const openAccountPage=async()=>{
    try{if(openWebsite)await openWebsite();else await window.timor.system.openExternal(ACCOUNTS_URL);}
    catch{setNote('Откройте timurcall.web.app в браузере и перейдите в Настройки → Аккаунты.');setError(true);}
  };
  const mediaTarget=accounts.find(a=>a.uid===mediaTargetUid&&ordinaryMediaTargetEligible(user,a));
  const visible=accounts.filter(a=>(a.name+' '+a.email+' '+a.uid).toLowerCase().includes(filter.toLowerCase()));
  return <section className="account-panel">
    <div className="account-head"><b><Users size={18}/> Аккаунты</b><button type="button" className="account-primary" disabled={!!busy||!!target} onClick={()=>void load()}><RefreshCw size={17} aria-hidden="true"/> {busy==='list'?'Загрузка…':loaded?'Обновить':'Загрузить аккаунты'}</button></div>
    <MediaAdminStatus owner={user} target={!target?mediaTarget:undefined} onClose={()=>setMediaTargetUid(null)}/>
    {!loaded&&!busy&&!error&&<p>Просмотреть зарегистрированных пользователей.</p>}
    {busy==='list'&&<p role="status">Получаем список аккаунтов…</p>}
    {note&&<p role={error?'alert':'status'}>{note}</p>}
    {fallback&&!busy&&<div className="account-fallback"><p>Если сервер не отвечает, список можно запросить на сайте. Google попросит дополнительное подтверждение только при необходимости.</p><button type="button" onClick={()=>void openAccountPage()}><ExternalLink size={16}/> Открыть на сайте</button></div>}
    {loaded&&<><label className="account-search"><Search size={16}/><input aria-label="Поиск аккаунта" placeholder="Поиск по нику, почте или UID" value={filter} onChange={e=>setFilter(e.target.value)}/></label>
      <small>Загружено: {accounts.length}{next?' · есть ещё':''}</small>
      <div className="account-list">{visible.map(a=><div className="account-row" key={a.uid}><div><b>{a.name||a.email||'Гость'}</b><small>{a.email||a.provider} · {a.disabled?'Отключён':a.verified?'Подтверждён':'Не подтверждён'}</small><small title={a.uid}>{a.uid}</small>{ordinaryMediaTargetEligible(user,a)&&<button type="button" disabled={!!busy||!!target} onClick={()=>{if(stillOwner()&&ordinaryMediaTargetEligible(auth.currentUser,a))setMediaTargetUid(a.uid);}}>Статус функций</button>}</div>
      {a.protected?<small>Владелец</small>:<button type="button" className="account-delete" aria-label={'Удалить '+(a.name||a.email||a.uid)} disabled={!!busy||!!target} onClick={()=>{setMediaTargetUid(null);setTarget(a);setConfirm('')}}><Trash2 size={17}/></button>}</div>)}
      {!visible.length&&<p>{accounts.length?'По вашему запросу ничего не найдено.':'Список пуст.'}</p>}</div>
      {next&&<button type="button" disabled={!!busy||!!target} onClick={()=>void load(true)}>Загрузить ещё</button>}
    </>}
    {target&&<div className="account-confirm" role="dialog" aria-label="Подтверждение удаления"><b>Удалить {target.name||target.email||target.uid} навсегда?</b><p>Это действие нельзя отменить. Введите УДАЛИТЬ для подтверждения.</p><input aria-label="Подтверждение" value={confirm} disabled={!!busy} onChange={e=>setConfirm(e.target.value)}/>
      <div className="account-head"><button type="button" disabled={!!busy} onClick={()=>setTarget(null)}>Отмена</button><button type="button" className="account-delete" disabled={!!busy||confirm!=='УДАЛИТЬ'} onClick={()=>void remove()}>{busy==='delete'?'Удаляем…':'Удалить навсегда'}</button></div></div>}
  </section>;
}
