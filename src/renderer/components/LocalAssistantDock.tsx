import { useCallback,useEffect,useRef,useState } from 'react';
import { Bot,ChevronDown,Copy,FileText,FolderOpen,Loader2,Sparkles,Square,Undo2,X } from 'lucide-react';
import type { LocalAssistantFacts,LocalAssistantOffer,LocalAssistantState } from '../../shared/assistantApi';
import type { AssistantBugKind } from '../../shared/buildAssistant';
import { useLauncher } from '../store';
import './localAssistant.css';

export function LocalAssistantDock({accountKey}:{accountKey:string|null}):JSX.Element|null{
 const L=useLauncher(),api=window.timor.assistant,id=L.selectedId;
 const [state,setState]=useState<LocalAssistantState|null>(null),[open,setOpen]=useState(false),[busy,setBusy]=useState(false);
 const [facts,setFacts]=useState<LocalAssistantFacts|null>(null),[offer,setOffer]=useState<LocalAssistantOffer|null>(null);
 const [notice,setNotice]=useState(''),[question,setQuestion]=useState('Как подобрать объём ОЗУ для этой сборки?'),[sha,setSha]=useState('');
 const [draft,setDraft]=useState(''),[bugKind,setBugKind]=useState<AssistantBugKind>('performance'),[undoConfirm,setUndoConfirm]=useState(false);
 const generation=useRef(0);const button=useRef<HTMLButtonElement>(null);
 const invalidate=useCallback(()=>{generation.current++;},[]);
 useEffect(()=>{
  if(!api)return;
  let live=true;void api.state().then(s=>{if(live)setState(s)}).catch(()=>undefined);
  const visibility=()=>{if(document.hidden){generation.current++;setOffer(null);setBusy(false);void api.stop().catch(()=>undefined)}else void api.state().then(setState).catch(()=>undefined)};
  document.addEventListener('visibilitychange',visibility);
  return()=>{live=false;invalidate();document.removeEventListener('visibilitychange',visibility);void api.stop().catch(()=>undefined)};
 },[api,invalidate]);
 useEffect(()=>{
  generation.current++;setOffer(null);setFacts(null);setDraft('');setBusy(false);setUndoConfirm(false);
  if(api)void api.stop().catch(()=>undefined);
 },[id,accountKey,api]);
 useEffect(()=>{
  if(!api||!open||!state?.enabled||!id)return;
  let live=true;void api.facts(id).then(f=>{if(live)setFacts(f)}).catch(e=>{if(live)setNotice(e.message)});
  return()=>{live=false};
 },[api,id,open,state?.enabled,L.instances]);
 if(!api||!state?.available)return null;
 const run=async(fn:()=>Promise<void>)=>{
  const seq=++generation.current;setBusy(true);setNotice('');
  try{await fn();}catch(e){if(seq===generation.current)setNotice((e as Error).message);}
  finally{if(seq===generation.current){setBusy(false);void api.state().then(setState).catch(()=>undefined);}}
 };
 const stop=()=>{generation.current++;setOffer(null);setBusy(false);setNotice('Остановлено.');void api.stop().then(()=>api.state()).then(setState).catch(()=>undefined);};
 const close=()=>{stop();setOpen(false);button.current?.focus();};
 const ask=(useModel:boolean)=>{
  if(!id)return;setOffer(null);
  void run(async()=>{const seq=generation.current,result=await api.propose(id,question,useModel);if(seq!==generation.current)return;setOffer(result);setNotice(result?'Проверьте предложенное изменение.':'Безопасное изменение ОЗУ не предложено.');});
 };
 const apply=()=>{if(!offer||offer.instanceId!==id)return;const reviewed=offer;setOffer(null);
  void run(async()=>{await api.apply(reviewed.instanceId,reviewed.token);await L.refresh();setNotice('Объём ОЗУ сохранён. Можно отменить изменение.');});};
 return <div className="local-ai-dock">
  {open&&<section role="dialog" aria-label="Локальный помощник" className="local-ai-panel card" onKeyDown={e=>{if(e.key==='Escape')close()}}>
   <header><span className="local-ai-avatar"><Bot size={21}/></span><div className="grow"><b>Помощник сборок</b><small className="muted">Только на этом компьютере</small></div>
    <button className="icon-btn" title="Остановить" disabled={!busy&&!state.busy} onClick={stop}><Square size={16}/></button>
    <button className="icon-btn" aria-label="Свернуть панель помощника" onClick={close}><ChevronDown size={20}/></button></header>
   <div className="local-ai-content">
   {!state.enabled?<><p>Помощник анализирует параметры выделяемой памяти выбранной сборки. Он не читает чаты, аккаунты, миры и не отправляет запросы в облако.</p>
    <button className="btn primary" onClick={()=>void run(async()=>setState(await api.enable(true)))}>Включить локальный помощник</button></>:<>
    {state.recovery&&<p className="muted small">{state.recovery}</p>}
    {facts?<div className="local-ai-facts"><b>{facts.name}</b><small>{facts.loader} · Minecraft {facts.mcVersion}</small><small>ОЗУ игры: {facts.ramMb} МБ · свободно {facts.hardware.freeRamMb} МБ · {facts.hardware.cpuThreads} потоков CPU</small></div>:<p className="muted">Выберите сборку.</p>}
    <button className="btn" disabled={!id||busy||facts?.running} onClick={()=>ask(false)}><Sparkles size={16}/> Быстрый анализ ОЗУ без модели</button>
    {facts?.running&&<p className="muted small">Закройте Minecraft для изменения параметров.</p>}
    <details className="local-ai-optional"><summary>Локальная GGUF-модель (необязательно)</summary>
      <p className="muted small">До 700 МБ, файл выбираете сами. Укажите контрольную сумму SHA-256 или SHA-512 из доверенного источника. Модель не скачивается автоматически.</p>
      {state.model?<><p><b>{state.model.name}</b><small className="muted"> · {Math.round(state.model.size/1048576)} МБ</small></p><button className="btn" disabled={busy} onClick={()=>void run(async()=>setState(await api.clearModel()))}><X size={15}/> Отключить модель</button></>:<>
      <label className="field">SHA-256 / SHA-512 модели<input value={sha} maxLength={128} onChange={e=>setSha(e.target.value)} placeholder="64 или 128 шестнадцатеричных символов"/></label>
      <button className="btn" disabled={busy||!/^([a-f0-9]{64}|[a-f0-9]{128})$/i.test(sha)} onClick={()=>void run(async()=>setState(await api.pickModel(sha)))}><FolderOpen size={16}/> Выбрать GGUF</button></>}
      <label className="field">Запрос о памяти<textarea rows={2} maxLength={1800} value={question} onChange={e=>setQuestion(e.target.value)}/></label>
      <button className="btn" disabled={busy||!state.model||!id||facts?.running} onClick={()=>ask(true)}><Bot size={16}/> Спросить локальную модель</button>
    </details>
    {busy&&<div role="status" className="local-ai-progress"><Loader2 size={16} className="spin"/> Работаю локально… <button className="btn" onClick={stop}>Стоп</button></div>}
    {offer&&<div className="local-ai-offer"><b>Предлагаемое изменение</b><span>{offer.instanceName}</span><strong>{offer.oldMb} → {offer.newMb} МБ</strong><small className="muted">Источник: {offer.source==='model'?'локальная модель':'правила подбора'}. {offer.usesDefault?'Будет задан лимит для этой сборки.':''} Результат производительности не гарантирован.</small>
      <div className="row"><button className="btn" onClick={stop}>Отмена</button><button className="btn primary" disabled={busy||facts?.running} onClick={apply}>Применить</button></div></div>}
    {state.canUndo&&(undoConfirm?<div className="local-ai-offer"><p>Отменить последнее изменение памяти, если оно не было изменено вручную?</p><div className="row"><button className="btn" onClick={()=>setUndoConfirm(false)}>Отмена</button><button className="btn primary" onClick={()=>{setUndoConfirm(false);void run(async()=>{await api.undo();await L.refresh();setNotice('Предыдущее значение возвращено.');})}}>Вернуть</button></div></div>:<button className="btn" disabled={busy} onClick={()=>setUndoConfirm(true)}><Undo2 size={16}/> Отменить последнее изменение</button>)}
    <details className="local-ai-optional"><summary>Черновик отчёта об ошибке</summary>
      <select aria-label="Тип проблемы" value={bugKind} onChange={e=>setBugKind(e.target.value as AssistantBugKind)}><option value="performance">Производительность</option><option value="launch">Запуск игры</option><option value="download">Загрузка</option><option value="login">Вход</option><option value="other">Другое</option></select>
      <button className="btn" disabled={!id||busy} onClick={()=>{if(id)void run(async()=>setDraft(await api.draft(id,bugKind)))}}><FileText size={16}/> Создать черновик</button>
      {draft&&<><textarea aria-label="Черновик" rows={6} value={draft} onChange={e=>setDraft(e.target.value)}/><button className="btn" onClick={()=>void navigator.clipboard.writeText(draft).then(()=>setNotice('Черновик скопирован.')).catch(()=>setNotice('Не удалось скопировать.'))}><Copy size={15}/> Копировать вручную</button></>}
    </details>
    <button className="btn" disabled={busy} onClick={()=>void run(async()=>{setOffer(null);setState(await api.enable(false));})}>Отключить помощника</button>
   </>}
   {notice&&<p role="status" className="muted small">{notice}</p>}
   </div>
  </section>}
  <button ref={button} className="local-ai-bubble" aria-label={open?'Закрыть помощника':'Открыть локального помощника'} title="Локальный помощник" onClick={()=>open?close():setOpen(true)}>{busy?<Loader2 size={20} className="spin"/>:<Bot size={23}/>}</button>
 </div>;
}
