import { useEffect, useRef, useState } from 'react';
import { ExternalLink, LifeBuoy, ShieldCheck, Keyboard, Monitor, Users, X } from 'lucide-react';
import { changeQuickAssist, INITIAL_QUICK_ASSIST, quickAssistLink, resolveQuickAssistPlatform, type QuickAssistEvent, type QuickAssistLink, type QuickAssistState, type HelpPlatform } from './quickAssistHandoff';
import './help-readiness.css';
export { QUICK_ASSIST_GUIDE } from './quickAssistHandoff';

/** A local, user-initiated walkthrough to Microsoft Quick Assist. Does not launch
 * or observe a session, capture a screen, accept requests, or send codes. */
export function HelpReadiness(): JSX.Element {
 const [platform,setPlatform]=useState<HelpPlatform>('checking'),platformRef=useRef<HelpPlatform>('checking');
 const [state,setState]=useState(INITIAL_QUICK_ASSIST),stateRef=useRef(state);
 const [busy,setBusy]=useState(false),[note,setNote]=useState('');
 const inFlight=useRef(false),generation=useRef(0);
 useEffect(()=>{
  let alive=true;
  const check=async()=>{
   const supported=await resolveQuickAssistPlatform(()=>window.timor.system.windowsDesktop?.());
   if(alive){platformRef.current=supported;setPlatform(supported);}
  };
  void check();return()=>{alive=false;platformRef.current='checking';generation.current++;};
 },[]);
 const change=(event:QuickAssistEvent,gesture:boolean)=>{
  if(platformRef.current!=='windows')return;
  const next=changeQuickAssist(stateRef.current,event,gesture);
  if(next===stateRef.current)return;
  generation.current++;stateRef.current=next;setState(next);setNote('');
 };
 const open=async(kind:QuickAssistLink,gesture:boolean)=>{
  if(platformRef.current!=='windows')return;
  const url=quickAssistLink(stateRef.current,kind,gesture);
  if(!url||inFlight.current)return;
  const current=generation.current;inFlight.current=true;setBusy(true);setNote('');
  try{await window.timor.system.openExternal(url);if(generation.current===current)setNote('Запрошено открытие официальной страницы. Дальше действуйте самостоятельно в браузере или Quick Assist.');}
  catch{if(generation.current===current)setNote('Не удалось открыть страницу. Найдите «Быстрая помощь» в меню Пуск или Microsoft Store.');}
  finally{inFlight.current=false;setBusy(false);}
 };
 return <QuickAssistHandoffView platform={platform} state={state} busy={busy} note={note} onChange={change} onOpen={open}/>;
}
interface HandoffProps{platform:HelpPlatform;state:QuickAssistState;busy:boolean;note:string;onChange:(event:QuickAssistEvent,gesture:boolean)=>void;onOpen:(kind:QuickAssistLink,gesture:boolean)=>void|Promise<void>}
export function QuickAssistHandoffView({platform,state,busy,note,onChange,onOpen}:HandoffProps):JSX.Element{
 const trustedText=state.role==='recipient'?'Я сам обратился за помощью к знакомому человеку.':'Знакомый человек сам попросил меня помочь.';
 return <section className="help-readiness" aria-label="Локальная инструкция помощи">
  <div className="help-readiness-head">
   <span className="help-readiness-icon"><LifeBuoy size={22} aria-hidden="true"/></span>
   <div><h3>Помощь владельца</h3><p className="muted small">Помощь с Minecraft, Java и подключением</p></div>
   <span className="help-readiness-status"><ShieldCheck size={15} aria-hidden="true"/> Доступ через лаунчер закрыт</span>
  </div>
  <p>Встроенного удалённого управления в лаунчере нет. Само обращение к владельцу не даёт ему доступ к компьютеру.</p>
  {platform==='checking'?<p role="status" className="muted small">Проверяем платформу Windows…</p>:platform==='unavailable'?<p role="status" className="muted small">Эта инструкция доступна в Windows EXE лаунчера, включая portable-версию. На Android и сайте удалённая помощь не поддерживается.</p>:<section className="help-readiness-steps" aria-label="Быстрая помощь Windows">
   <h3>Быстрая помощь Microsoft · Windows 10 и 11</h3>
   <p className="muted small">Отдельное официальное приложение Microsoft Quick Assist. Лаунчер не проверяет, установлено ли оно, доступен ли Store или уже открыт внешний сеанс. Личность помощника проверяете сами. Показывайте экран и разрешайте управление только по своему желанию.</p>
   <div className="help-readiness-roles" role="group" aria-label="Что вы хотите сделать">
    <button type="button" className={`btn ${state.role==='recipient'?'primary':''}`} aria-pressed={state.role==='recipient'} onClick={e=>onChange({kind:'role',role:'recipient'},e.nativeEvent.isTrusted)}><Monitor size={18} aria-hidden="true"/> Получить помощь</button>
    <button type="button" className={`btn ${state.role==='helper'?'primary':''}`} aria-pressed={state.role==='helper'} onClick={e=>onChange({kind:'role',role:'helper'},e.nativeEvent.isTrusted)}><Users size={18} aria-hidden="true"/> Помочь знакомому</button>
   </div>
   {state.role&&<>
    <label className="help-readiness-trust"><input type="checkbox" checked={state.trusted} onChange={e=>onChange({kind:'trust',value:e.target.checked},e.nativeEvent.isTrusted)}/><span>{trustedText}</span></label>
    {!state.prepared&&<button type="button" className="btn primary" disabled={!state.trusted} onClick={e=>onChange({kind:'prepare'},e.nativeEvent.isTrusted)}>Показать безопасные шаги</button>}
    {state.prepared&&<>
     <div className="help-readiness-shortcut"><Keyboard size={20} aria-hidden="true"/><div><b>Откройте Quick Assist вручную</b><div className="help-readiness-keys"><kbd>Ctrl</kbd> + <kbd>Win</kbd> + <kbd>Q</kbd></div><p className="muted small">Или найдите «Быстрая помощь» через меню Пуск.</p></div></div>
     {state.role==='recipient'?<ol>
      <li>Закройте личные документы и переписку. Убедитесь, что знаете, кто помогает.</li>
      <li>Вводите временный код только в Quick Assist. Лаунчер его не запрашивает.</li>
      <li>Проверьте имя помощника и сами разрешите показ экрана. Управление требует отдельного согласия; при сомнениях отклоните его.</li>
      <li>Чтобы прекратить управление, нажмите «Отменить управление» в Quick Assist. Для разрыва связи нажмите «Выйти».</li>
     </ol>:<ol>
      <li>Выберите помощь другому человеку в Quick Assist и войдите в свой аккаунт Microsoft, если потребуется.</li>
      <li>Передайте временный код знакомому самостоятельно, только по договорённости; не публикуйте его.</li>
      <li>Дождитесь, пока он сам подтвердит показ экрана. Для управления потребуется ещё одно его согласие; если он откажет, не настаивайте.</li>
      <li>Завершите помощь кнопкой «Выйти» в Quick Assist.</li>
     </ol>}
     <div className="help-readiness-links">
      <button type="button" className="btn" disabled={busy} onClick={e=>void onOpen('guide',e.nativeEvent.isTrusted)}><ExternalLink size={16} aria-hidden="true"/> Официальная инструкция Microsoft</button>
      <button type="button" className="btn" disabled={busy} onClick={e=>void onOpen('store',e.nativeEvent.isTrusted)}><ExternalLink size={16} aria-hidden="true"/> Установить / открыть через Microsoft Store</button>
     </div>
     <p className="muted small">На официальной странице Microsoft есть кнопка запуска Quick Assist. Если приложение отсутствует, попробуйте установить его из Store сами. В организации доступ к Store может быть ограничен.</p>
    </>}
    <button type="button" className="btn" onClick={e=>onChange({kind:'reset'},e.nativeEvent.isTrusted)}><X size={15} aria-hidden="true"/> Закрыть инструкцию</button>
   </>}
   {note&&<p role="status" className="muted small">{note}</p>}
   <p className="muted small">Лаунчер не запускает сеанс Quick Assist, не получает его код, не видит экран и не управляет компьютером. Закрытие этой инструкции не завершает внешнюю сессию: остановить её нужно в самом Quick Assist.</p>
  </section>}
 </section>;
}
