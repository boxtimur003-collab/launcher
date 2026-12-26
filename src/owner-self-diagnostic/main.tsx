import { useEffect, useRef, useState, type MouseEvent } from 'react';
import { createRoot } from 'react-dom/client';
import type { Auth } from 'firebase/auth';
import { TURN_ADMIN_EMAIL } from '../shared/turnConfig';
import { OwnerSelfDiagnostic } from './OwnerSelfDiagnosticPanel';
import { TEMP_OWNER_DIAGNOSTIC_ENABLED, isExactGuidanceRoute, diagnosticRouteFocused } from './routePolicy';
import { checkTemporaryPermit } from './temporaryPermit';
import './style.css';
const ready=TEMP_OWNER_DIAGNOSTIC_ENABLED && isExactGuidanceRoute(location.href,isSecureContext,window.top===window.self);
function abortable<T>(operation:Promise<T>,signal:AbortSignal):Promise<T>{
  if(signal.aborted)return Promise.reject(Error('unavailable'));
  return new Promise<T>((resolve,reject)=>{const abort=()=>reject(Error('unavailable'));signal.addEventListener('abort',abort,{once:true});operation.then(resolve,reject).finally(()=>signal.removeEventListener('abort',abort));});
}
export function TemporaryDiagnosticPage(){
  const [auth,setAuth]=useState<Auth|null>(null),[busy,setBusy]=useState(false),[note,setNote]=useState('');
  const pending=useRef<AbortController|null>(null);
  useEffect(()=>{
    if(!ready)return;
    const clear=()=>{pending.current?.abort();pending.current=null;setAuth(null);setBusy(false);setNote('');};
    const hidden=()=>{if(document.hidden)clear();};
    window.addEventListener('blur',clear);window.addEventListener('pagehide',clear);document.addEventListener('visibilitychange',hidden);
    return()=>{pending.current?.abort();window.removeEventListener('blur',clear);window.removeEventListener('pagehide',clear);document.removeEventListener('visibilitychange',hidden);};
  },[]);
  const open=async(e:MouseEvent<HTMLButtonElement>)=>{
    if(!ready||pending.current||!e.nativeEvent.isTrusted||!navigator.userActivation?.isActive||!diagnosticRouteFocused())return;
    const c=new AbortController();pending.current=c;setBusy(true);setNote('');
    const timeout=setTimeout(()=>c.abort(),5000);
    try{
      // First explicit click only restores an existing official session.
      // No Firebase auth import/init until fresh live permit and SW check.
      if(!await checkTemporaryPermit(c.signal))throw Error('unavailable');
      if(c.signal.aborted||!diagnosticRouteFocused())throw Error('unavailable');
      const a=await abortable(import('./auth'),c.signal);
      await abortable(a.auth.authStateReady(),c.signal);
      const u=a.auth.currentUser;
      if(c.signal.aborted||pending.current!==c||!diagnosticRouteFocused()||!u||!u.emailVerified||
        u.email!==TURN_ADMIN_EMAIL||!u.providerData.some(p=>p.providerId==='google.com'))throw Error('unavailable');
      setAuth(a.auth);
    }catch{if(pending.current===c)setNote('Проверка недоступна. Новый вход не запрашивается.');}
    finally{clearTimeout(timeout);if(pending.current===c){pending.current=null;setBusy(false);}c.abort();}
  };
  if(!ready)return <section className="card"><h1>Проверка текущего входа</h1><p role="status">Временная диагностика отключена.</p></section>;
  return <section className="card"><h1>Проверка текущего входа</h1>
    <p>Проверяются только признаки вашего уже выполненного входа. Аккаунты и права доступа не меняются.</p>
    {!auth?<button type="button" disabled={busy} onClick={open}>Открыть проверку существующего входа</button>:<OwnerSelfDiagnostic auth={auth}/>}
    <p role="status">{note}</p>
  </section>;
}
createRoot(document.getElementById('root')!).render(<TemporaryDiagnosticPage/>);
