import {MODEL_CATALOG,MODEL_LICENSE,MODEL_REPO,modelUrl} from '../../shared/assistantModelCatalog';
import {basicAssistantReply} from '../../shared/assistantBasic';
import {ASSISTANT_GUIDE_TOPICS,assistantGuideTopic,assistantGuideCard,type AssistantGuideTopicId,type AssistantGuideCardId} from '../../shared/assistantTopicGuide';
import { FAILURE_ASSISTANT_OPEN } from './FailureAssistantButton';
import { MARKER_LABEL,MARKER_ADVICE,type FailureReport } from '../../shared/assistantCrash';
import { useCallback,useEffect,useRef,useState } from 'react';
import { Bot,ChevronDown,Copy,FileText,FolderOpen,Loader2,Sparkles,Square,Undo2,X } from 'lucide-react';
import type { LocalAssistantFacts,LocalAssistantOffer,LocalAssistantState } from '../../shared/assistantApi';
import type { AssistantBugKind } from '../../shared/buildAssistant';
import { useLauncher } from '../store';
import './localAssistant.css';

// Recommended variant only. A recommendation is not an installed/verified file.
const DEFAULT_MODEL=MODEL_CATALOG[0];
const DEFAULT_MODEL_SIZE_MIB=Math.round(DEFAULT_MODEL.size/1024**2);
const gib=(mib:number)=>`${(Math.floor(mib*10/1024)/10).toLocaleString('ru-RU',{minimumFractionDigits:1,maximumFractionDigits:1})} ГиБ`;

export function LocalAssistantDock({accountKey}:{accountKey:string|null}):JSX.Element|null{
 const L=useLauncher(),api=window.timor.assistant,id=L.selectedId;
 const [state,setState]=useState<LocalAssistantState|null>(null),[open,setOpen]=useState(false),[busy,setBusy]=useState(false);
 const [facts,setFacts]=useState<LocalAssistantFacts|null>(null),[offer,setOffer]=useState<LocalAssistantOffer|null>(null);
 const [notice,setNotice]=useState(''),[question,setQuestion]=useState('');
 const [manualDownloadConfirm,setManualDownloadConfirm]=useState(false);
 const [basic,setBasic]=useState(''),[basicReply,setBasicReply]=useState('Привет! Я встроенный помощник без нейросети.');
 const [guideTopic,setGuideTopic]=useState<AssistantGuideTopicId|null>(null),[guideCard,setGuideCard]=useState<AssistantGuideCardId|null>(null);
 const selectedGuideTopic=assistantGuideTopic(guideTopic),selectedGuideCard=assistantGuideCard(guideTopic,guideCard);
 const [failureId,setFailureId]=useState<string|null>(null),[failureReport,setFailureReport]=useState<FailureReport|null>(null);
 const [draft,setDraft]=useState(''),[bugKind,setBugKind]=useState<AssistantBugKind>('performance'),[undoConfirm,setUndoConfirm]=useState(false);
 const previousAccount=useRef(accountKey);const generation=useRef(0);const button=useRef<HTMLButtonElement>(null);
 const pollInFlight=useRef(false);const pollBusy=useRef(false);const nudgePoll=useRef<(()=>void)|null>(null);
 const pollWanted=Boolean(busy||state?.busy||state?.settling||state?.setup);pollBusy.current=pollWanted;
 const invalidate=useCallback(()=>{generation.current++;},[]);
 useEffect(()=>{
  if(!api)return;
  let live=true;void api.state().then(s=>{if(live)setState(s)}).catch(()=>undefined);
  const visibility=()=>{if(document.hidden){generation.current++;setOffer(null);setBusy(false);setManualDownloadConfirm(false);void api.suspend().catch(()=>undefined)}else void api.state().then(setState).catch(()=>undefined)};
  document.addEventListener('visibilitychange',visibility);
  return()=>{live=false;invalidate();document.removeEventListener('visibilitychange',visibility);void api.enable(false).catch(()=>undefined)};
 },[api,invalidate]);
 useEffect(()=>{
  if(previousAccount.current===accountKey)return;
  previousAccount.current=accountKey;generation.current++;setManualDownloadConfirm(false);setState(null);setOffer(null);setFailureId(null);setFailureReport(null);setOpen(false);setNotice('');setBasic('');setBasicReply('Привет! Я встроенный помощник без нейросети.');setGuideTopic(null);setGuideCard(null);setQuestion('');setDraft('');setFacts(null);setBusy(false);setUndoConfirm(false);
  if(api)void api.enable(false).then(setState).catch(()=>undefined);
 },[accountKey,api]);
 useEffect(()=>{
  generation.current++;setManualDownloadConfirm(false);setOffer(null);setFailureId(null);setFailureReport(null);setFacts(null);setDraft('');setBusy(false);setUndoConfirm(false);
  if(api)void api.suspend().catch(()=>undefined);
 },[id,accountKey,api]);
 useEffect(()=>{
  if(!api||!open||!state?.enabled||!id)return;
  let live=true;void api.facts(id).then(f=>{if(live)setFacts(f)}).catch(e=>{if(live)setNotice(e.message)});
  return()=>{live=false};
 },[api,id,open,state?.enabled,L.instances]);
 useEffect(()=>{
  if(!api)return;
  const openFailure=(event:Event)=>{
   const request=(event as CustomEvent<unknown>).detail;if(typeof request!=='string'||!/^[-a-f0-9]{36}$/i.test(request))return;
   const seq=++generation.current;setManualDownloadConfirm(false);setFailureId(request);setFailureReport(null);setOffer(null);setOpen(true);setBusy(true);setNotice('');
   void (async()=>{try{await api.stop();const latest=await api.state();if(seq!==generation.current)return;setState(latest);if(!latest.enabled){setNotice('Сначала включите локального помощника.');return;}const r=await api.diagnose(request,false);if(seq===generation.current)setFailureReport(r);}
    catch(e){if(seq===generation.current)setNotice((e as Error).message);}
    finally{if(seq===generation.current){setBusy(false);void api.state().then(setState).catch(()=>undefined);}}
   })();
  };
  window.addEventListener(FAILURE_ASSISTANT_OPEN,openFailure);return()=>window.removeEventListener(FAILURE_ASSISTANT_OPEN,openFailure);
 },[api]);
 // Poll at most once in flight. Idle panels need far fewer IPC calls; active
 // inference/setup keeps the existing refresh rate. Ignore a poll started
 // before a new operation/account/selection boundary or a hidden panel.
 useEffect(()=>{
  if(!api||!open)return;
  let active=true,timer:number|undefined;
  const schedule=(delay=pollBusy.current?750:3000)=>{
   if(timer!==undefined)window.clearTimeout(timer);
   if(active&&!document.hidden)timer=window.setTimeout(()=>void poll(),delay);
  };
  const poll=async()=>{
   if(!active||document.hidden)return;
   if(pollInFlight.current){schedule(750);return;}
   pollInFlight.current=true;const seq=generation.current;
   let nextBusy=false;
   try{const x=await api.state();if(active&&!document.hidden&&seq===generation.current){nextBusy=Boolean(x.busy||x.settling||x.setup);setState(x);}}
   catch{/* transient IPC failure: leave the current state visible */}
   finally{pollInFlight.current=false;schedule(nextBusy||pollBusy.current?750:3000);}
  };
  const visibility=()=>{if(document.hidden){if(timer!==undefined)window.clearTimeout(timer);}else schedule(750);};
  document.addEventListener('visibilitychange',visibility);nudgePoll.current=()=>{if(!pollInFlight.current)schedule(750);};schedule(750);
  return()=>{active=false;nudgePoll.current=null;if(timer!==undefined)window.clearTimeout(timer);document.removeEventListener('visibilitychange',visibility);};
 },[api,open]);
 useEffect(()=>{if(pollWanted)nudgePoll.current?.();},[pollWanted]);
 if(!api||!state?.available)return null;
 const workBlocked=busy||state.busy||state.settling;
 const checkedQ3=state.calibration?.recommended===DEFAULT_MODEL.id&&state.calibration.eligible.includes(DEFAULT_MODEL.id);
 const recommendedQ3=Boolean(checkedQ3&&state.modelRuntimeReady&&state.calibration?.device);
 const run=async(fn:()=>Promise<void>)=>{
  const seq=++generation.current;setManualDownloadConfirm(false);setBusy(true);setNotice('');
  try{await fn();}catch(e){if(seq===generation.current)setNotice((e as Error).message);}
  finally{if(seq===generation.current){setBusy(false);void api.state().then(setState).catch(()=>undefined);}}
 };
 const checkDevice=(enable=false)=>void run(async()=>{
  const seq=generation.current;
  if(enable){const enabled=await api.enable(true);if(seq!==generation.current)return;setState(enabled);if(!enabled.enabled)return;}
  const next=await api.calibrate();if(seq!==generation.current)return;setState(next);
 });
 const stop=()=>{const seq=++generation.current;setManualDownloadConfirm(false);setOffer(null);setBusy(false);setNotice('Остановка запрошена.');setFailureReport(null);void api.stop().then(()=>api.state()).then(next=>{if(seq!==generation.current)return;setState(next);setNotice(next.settling||next.busy?'Остановка запрошена; ждём завершения локальной работы.':next.recovery??'Остановлено.');}).catch(()=>{if(seq===generation.current)setNotice('Не удалось подтвердить остановку.');});};
 const close=()=>{generation.current++;setManualDownloadConfirm(false);setGuideTopic(null);setGuideCard(null);setOffer(null);setBusy(false);setFailureId(null);setFailureReport(null);setOpen(false);void api.suspend().catch(()=>undefined);button.current?.focus();};
 const ask=(useModel:boolean)=>{
  if(!id)return;setOffer(null);
  void run(async()=>{const seq=generation.current,result=await api.propose(id,question,useModel);if(seq!==generation.current)return;setOffer(result);setNotice(result?'Проверьте предложенное изменение.':useModel?'Безопасное предложение по точному запросу не получено. Например: «Установи ОЗУ до 4096 МБ». Для автоматического подбора используйте анализ без модели.':'Безопасное изменение ОЗУ не предложено.');});
 };
 const copyModelLink=async()=>{const seq=generation.current;try{await navigator.clipboard.writeText(modelUrl(DEFAULT_MODEL));if(seq!==generation.current)return;setNotice('Официальная ссылка скопирована. Откройте её вручную в браузере, если нужен файл.');}catch{if(seq!==generation.current)return;setNotice('Не удалось скопировать ссылку. Источник: '+MODEL_REPO+'.');}};
 const installModel=()=>void run(async()=>{
  const seq=generation.current,m=DEFAULT_MODEL;
  // The host gate remains authoritative, and its native confirmation is mandatory.
  // Never reuse an earlier hardware result or initiate a download on render.
  const checked=await api.calibrate();if(seq!==generation.current)return;setState(checked);
  if(!checked.enabled||!checked.modelRuntimeReady||!checked.managedDownloadReady||checked.busy||checked.settling){setNotice('Автоматическая загрузка недоступна. Можно подключить готовый Q3 вручную.');return;}
  if(checked.calibration?.recommended!==m.id||!checked.calibration.eligible.includes(m.id)){setNotice(checked.calibration?.reason??'Не хватает ресурсов для Qwen. Быстрый анализ работает без модели.');return;}
  const next=await api.downloadModel(m.id);if(seq!==generation.current)return;setState(next);
  setNotice(next.model?.name===m.file&&next.cachedModelId===m.id?'Qwen подключена, размер и SHA-256 проверены. Модель запустится только по вашему запросу.':'Загрузка не начата или отменена.');
 });
 const disconnectModel=()=>void run(async()=>{
  const seq=generation.current,next=await api.clearModel();
  if(seq!==generation.current)return;
  setState(next);
  if(next.model!==null){setNotice('Отключение модели не подтверждено.');return;}
  // clearModel calls the host's stop(), invalidating every outstanding offer
  // and reviewed repair token. Keep read-only diagnostic findings, not actions.
  setOffer(null);
  setFailureReport(report=>report?.repairAvailable?{...report,repairAvailable:false}:report);
  setNotice('Модель отключена. Файл остаётся на диске.');
 });
 const openModelDownload=()=>{
  // The download is an explicit browser handoff, never automatic on enable/render.
  if(!manualDownloadConfirm||!state.modelRuntimeReady||state.model||workBlocked)return;
  setManualDownloadConfirm(false);
  void run(async()=>{
   const seq=generation.current;if(!window.timor.system?.openExternal){setNotice('Открытие браузера недоступно; скопируйте официальную ссылку в сведениях о модели.');return;}
   await window.timor.system.openExternal(modelUrl(DEFAULT_MODEL));if(seq!==generation.current)return;
   setNotice('Официальная ссылка открыта в браузере. Когда файл скачан, нажмите «Подключить скачанную Qwen».');
  });
 };
 const pickDefaultModel=()=>{
  if(!state.modelRuntimeReady||state.model||workBlocked)return;
  setManualDownloadConfirm(false);
  void run(async()=>{const seq=generation.current,next=await api.pickModel(DEFAULT_MODEL.sha256);if(seq!==generation.current)return;setState(next);setNotice(next.model?'Qwen подключена: размер и SHA-256 проверены. Модель запустится только по вашему запросу.':'Модель не выбрана. Можно подключить её позже.');});
 };
 const apply=()=>{if(!offer||(!failureId&&offer.instanceId!==id))return;const reviewed=offer;setOffer(null);
  void run(async()=>{await api.apply(reviewed.instanceId,reviewed.token);await L.refresh();setFailureReport(r=>r?{...r,repairAvailable:false}:r);setNotice('Объём ОЗУ сохранён. Можно отменить изменение.');});};
 return <div className="local-ai-dock">
  {open&&<section role="dialog" aria-label="Локальный помощник" className="local-ai-panel card" onKeyDown={e=>{if(e.key==='Escape')close()}}>
   <header><span className="local-ai-avatar"><Bot size={21}/></span><div className="grow"><b>Помощник сборок</b><small className="muted">Только на этом компьютере</small></div>
    <button className="icon-btn" title="Остановить" aria-label="Остановить локальную работу" disabled={!busy&&!state.busy} onClick={stop}><Square size={16}/></button>
    <button className="icon-btn" aria-label="Свернуть панель помощника" onClick={close}><ChevronDown size={20}/></button></header>
   <div className="local-ai-content">
   {notice&&<p role="status" className="muted small">{notice}</p>}
   {!state.enabled?<><h3 className="local-ai-welcome">Локальная помощь для Minecraft</h3><p>Проверка памяти сборки и возможных причин сбоя. Не читает чаты, аккаунты и миры, не управляет компьютером.</p>
    <button className="btn primary" onClick={()=>checkDevice(true)}>Включить и проверить устройство</button><small>Короткая проверка устройства. Нейросеть необязательна, загрузок не будет.</small></>:<>
    {state.recovery&&<p className="muted small">{state.recovery}</p>}
    {(busy||state.busy||state.settling)&&<div role="status" className="local-ai-progress"><Loader2 size={16} className="spin"/> {state.settling?'Ожидаем завершения остановки и закрытия ресурсов предыдущей модели…':'Работаю локально…'} {!state.settling&&<button className="btn" onClick={stop}>Стоп</button>}</div>}
    {failureId?<div className="local-ai-facts"><b>Локальный разбор ошибки</b><small>Сначала анализ по правилам. Локальная модель запускается только отдельной кнопкой; ей передаются только фиксированные признаки исключений.</small>{failureReport&&<><small>{failureReport.source==='model'?'Возможная причина по локальной модели':'Разбор по проверенным правилам (без модели)'}</small><strong>{MARKER_LABEL[failureReport.cause]}</strong><ul>{failureReport.evidence.map(m=><li key={m}>{MARKER_LABEL[m]}</li>)}</ul><p>{MARKER_ADVICE[failureReport.cause]}</p><small>Это предположение, а не гарантия исправления.</small>{failureReport.repairAvailable&&!offer&&<button className="btn primary" disabled={busy} onClick={()=>void run(async()=>{const r=await api.repairFailure(failureId);setOffer(r);setNotice(r?'Проверьте предлагаемое изменение памяти.':'Безопасное восстановление недоступно.');})}>Исправить</button>}{!failureReport.repairAvailable&&<small>Только рекомендации: нет подтверждённого безопасного изменения.</small>}</>}<button className="btn" disabled={busy} onClick={()=>{stop();setFailureId(null);setFailureReport(null);}}>Вернуться к помощнику</button></div>:facts?<div className="local-ai-facts"><b>{facts.name}</b><small>{facts.loader} · Minecraft {facts.mcVersion}</small><small>ОЗУ игры: {facts.ramMb} МБ · свободно {facts.hardware.freeRamMb} МБ · {facts.hardware.cpuThreads} потоков CPU</small></div>:<p className="muted">Выберите сборку.</p>}
    {!failureId&&<button className="btn" disabled={!id||workBlocked||facts?.running} onClick={()=>ask(false)}><Sparkles size={16}/> Быстрый анализ ОЗУ без модели</button>}
    {!failureId&&facts?.running&&<p className="muted small">Закройте Minecraft для изменения параметров.</p>}
    <div className="local-ai-facts local-ai-model-card" aria-label="Qwen: модель по умолчанию">
      <div className="local-ai-model-heading"><b>Qwen · локальная модель</b><span className="local-ai-status" data-ready={Boolean(state.model&&state.modelRuntimeReady)}>{!state.modelRuntimeReady?'Недоступна':state.model?'Подключена':'Не подключена'}</span></div>
      <small>Необязательная нейросеть: точный запрос об ОЗУ и уточнение причины сбоя. Не свободный чат.</small>
      {!state.modelRuntimeReady&&<p role="status" className="local-ai-subtle">Ручной запуск Qwen сейчас недоступен. Быстрый анализ и справка работают без модели.</p>}
      <section className="local-ai-device-check" aria-label="Подбор Qwen по устройству">
       <button className="btn" disabled={workBlocked} onClick={()=>checkDevice()}>Проверить устройство</button>
       {state.calibration?<div role="status" className="local-ai-device-result">
        <b>{recommendedQ3?'Рекомендуется Qwen Q3':!state.modelRuntimeReady?'Запуск Qwen недоступен': 'Рекомендуется помощь без модели'}</b>
        {state.calibration.device?<dl className="local-ai-device-metrics"><div><dt>ОЗУ всего</dt><dd>{gib(state.calibration.device.totalRamMiB)}</dd></div><div><dt>Свободно ОЗУ</dt><dd>{gib(state.calibration.device.freeRamMiB)}</dd></div><div><dt>Свободно на диске</dt><dd>{gib(state.calibration.device.freeDiskMiB)}</dd></div><div><dt>Потоки CPU</dt><dd>{state.calibration.device.cpuThreads}</dd></div></dl>:<small>Численные показатели проверки недоступны; повторите проверку.</small>}
        <small>{!state.modelRuntimeReady&&checkedQ3?'Ресурсы подходят для Q3, но запуск недоступен в этой версии. ':''}{state.calibration.reason}</small>
        <small>Данные на момент проверки. Qwen не запускалась; качество ответов не измерялось.</small>
        <small>Для Q3: минимум 4 ГиБ всего, 3 ГиБ свободно, около 1,9 ГиБ на диске и 2 потока CPU.</small>
       </div>:<small>Проверка покажет свободную ОЗУ, диск и потоки CPU без запуска модели и без загрузок.</small>}
       <div className="local-ai-model-variants" aria-label="Варианты Qwen">
        <small>Одна модель Qwen 2.5 0.5B · три варианта сжатия, не разные задачи.</small>
        {MODEL_CATALOG.map(m=><div key={m.id} className="local-ai-model-variant" data-recommended={m.id===DEFAULT_MODEL.id&&recommendedQ3}>
         <div><b>{m.label.split(' · ')[1]}</b><small>{Math.round(m.size/1024**2)} МиБ</small></div>
         <small>{m.id!==DEFAULT_MODEL.id?'Недоступен · требует проверок':!state.modelRuntimeReady?'Запуск недоступен':recommendedQ3?'Подходит устройству':state.calibration?'Не рекомендован по проверке':'Проверка не проведена'}</small>
        </div>)}
       </div>
      </section>
      {state.model?<small className="local-ai-subtle">Qwen 2.5 · {Math.round(state.model.size/1048576)} МиБ · SHA-256 проверена</small>:<>
        <b>Выбрана по умолчанию: {DEFAULT_MODEL.label}</b>
        <small>Официальная модель · {DEFAULT_MODEL_SIZE_MIB} МиБ · {MODEL_LICENSE}. Файл ещё не подключён.</small>
        {state.managedDownloadReady&&state.modelRuntimeReady&&!failureId?<>
          <small>Для установки нужны 4 ГиБ ОЗУ всего, 3 ГиБ свободно, около 1,9 ГиБ на диске и 2 потока CPU. Перед загрузкой проверим ресурсы и спросим подтверждение.</small>
          <button className="btn primary" disabled={!state.managedDownloadReady||!state.modelRuntimeReady||workBlocked} onClick={installModel}>{state.cachedModelId===DEFAULT_MODEL.id?'Проверить и подключить Qwen':'Установить Qwen'}</button>
        </>:<>
          <small>Автоустановка пока отключена. Один раз скачайте официальный файл и подключите его кнопкой ниже.</small>
          {manualDownloadConfirm&&state.modelRuntimeReady?<div className="local-ai-offer" role="group" aria-label="Подтверждение загрузки Qwen">
            <b>Скачать {DEFAULT_MODEL_SIZE_MIB} МиБ?</b>
            <small>Откроется браузер с официальной ссылкой Hugging Face. Место сохранения выбирается в браузере; перед подключением лаунчер проверит точный размер и SHA-256.</small>
            <div className="row"><button className="btn" onClick={()=>setManualDownloadConfirm(false)}>Отмена</button><button className="btn primary" disabled={workBlocked} onClick={openModelDownload}>Продолжить в браузере</button></div>
          </div>:<button className="btn primary" disabled={!state.modelRuntimeReady||workBlocked} onClick={()=>setManualDownloadConfirm(true)}>Скачать Qwen · {DEFAULT_MODEL_SIZE_MIB} МиБ</button>}
        </>}
        <button className="btn" disabled={!state.modelRuntimeReady||workBlocked} onClick={pickDefaultModel}><FolderOpen size={16}/> Подключить скачанную Qwen</button>
      </>}
      <details className="local-ai-model-details">
        <summary>{state.model?'Файл и проверка устройства':'Сведения о модели и ссылка'}</summary>
        {state.model?<><small>{state.model.name} · только чтение</small><button className="btn" disabled={workBlocked} onClick={disconnectModel}><X size={15}/> Отключить модель (файл остаётся)</button></>:<><small>{DEFAULT_MODEL.file} · {MODEL_LICENSE}.</small><small>Источник: {MODEL_REPO}. При ручном скачивании сохраните файл в обычной папке системного диска Windows и подключите кнопкой выше. Лаунчер проверит точный размер и SHA-256.</small><button className="btn" onClick={()=>void copyModelLink()}><Copy size={15}/> Копировать официальную ссылку</button></>}
        {state.managedDownloadReady&&<button className="btn" disabled={workBlocked} onClick={()=>void run(async()=>setState(await api.resetSetup()))}>Сбросить выбор (файл остаётся)</button>}
        <small>Только официальный Q3. Q4/Q6 и произвольные GGUF отключены.</small>
      </details>
      {state.setup?.phase==='downloading'&&<small role="status">Загрузка: {Math.floor((state.setup.received??0)/1024**2)} / {Math.floor((state.setup.total??0)/1024**2)} МиБ. Ход загрузки есть в центре «Загрузки».</small>}
      {state.setup?.phase==='verifying'&&<small role="status">Проверяю размер и контрольную сумму…</small>}
      {state.setup?.phase==='calibrating'&&<small role="status">Проверяю ресурсы…</small>}
    </div>

    {state.model&&<div className="local-ai-facts" aria-label="Поддерживаемый запрос Qwen"><b>{failureId?'Уточнение причины сбоя Qwen':'Проверка точного лимита ОЗУ Qwen'}</b>
      {!failureId&&<><label className="field">Точный запрос об ОЗУ<textarea rows={2} maxLength={1800} placeholder="Установи ОЗУ до 4096 МБ" value={question} disabled={workBlocked} onChange={e=>{setQuestion(e.target.value);if(offer?.source==='model'){setOffer(null);void api.stop().catch(()=>undefined);}}}/></label><small>Укажите новый объём. Модель может лишь подтвердить ваш запрос. {state.mutationReady?'Применение только после отдельного подтверждения.':'Помощник не меняет настройки ОЗУ; используйте обычные параметры сборки для ручного изменения.'}</small>
      <button className="btn" disabled={!state.modelRuntimeReady||workBlocked||!state.model||!id||!question.trim()||facts?.running} onClick={()=>ask(true)}><Bot size={16}/> Проверить точный запрос Qwen</button></>}
      {failureId&&<button className="btn" disabled={!state.modelRuntimeReady||workBlocked||!state.model} onClick={()=>void run(async()=>{const seq=generation.current;setOffer(null);setFailureReport(null);const report=await api.diagnose(failureId,true);if(seq===generation.current)setFailureReport(report);})}><Bot size={16}/> Повторить анализ локальной моделью</button>}
    </div>}
    {!state.mutationReady&&!state.model&&<small className="local-ai-subtle">Помощник не меняет настройки ОЗУ.</small>}
    {offer&&<div className="local-ai-offer"><b>Предлагаемое изменение</b><span>{offer.instanceName}</span><strong>{offer.oldMb} → {offer.newMb} МБ</strong><small className="muted">Источник: {offer.source==='model'?'локальная модель подтвердила введённый объём':'правила подбора'}. {offer.usesDefault?'Будет задан лимит для этой сборки.':''} Результат производительности не гарантирован.</small>{!state.mutationReady&&<small>Применение помощником отключено. Настройки не изменены; при необходимости укажите значение в обычных параметрах выбранной сборки.</small>}
      <div className="row"><button className="btn" onClick={stop}>Отмена</button><button className="btn primary" disabled={!state.mutationReady||workBlocked||(!failureId&&facts?.running)} onClick={apply}>Применить</button></div></div>}
    {state.canUndo&&(undoConfirm?<div className="local-ai-offer"><p>Отменить последнее изменение памяти, если оно не было изменено вручную?</p><div className="row"><button className="btn" onClick={()=>setUndoConfirm(false)}>Отмена</button><button className="btn primary" onClick={()=>{setUndoConfirm(false);void run(async()=>{await api.undo();await L.refresh();setNotice('Предыдущее значение возвращено.');})}}>Вернуть</button></div></div>:<button className="btn" disabled={busy} onClick={()=>setUndoConfirm(true)}><Undo2 size={16}/> Отменить последнее изменение</button>)}
    {!failureId&&<details className="local-ai-optional"><summary>Справка по темам (без модели)</summary>
      <small className="muted">Выберите тему, затем конкретный вопрос. Это проверенные локальные подсказки, без запуска Qwen и изменения настроек.</small>
      <label className="field">Тема справки<select aria-label="Тема справки" value={guideTopic??''} onChange={e=>{setGuideTopic(assistantGuideTopic(e.target.value)?.id??null);setGuideCard(null);}}><option value="">Выберите тему</option>{ASSISTANT_GUIDE_TOPICS.map(topic=><option key={topic.id} value={topic.id}>{topic.label}</option>)}</select></label>
      {selectedGuideTopic&&<div className="local-ai-facts" aria-label="Вопросы выбранной темы">{selectedGuideTopic.cards.map(card=><button key={card.id} type="button" className="btn" aria-pressed={guideCard===card.id} onClick={()=>setGuideCard(card.id)}>{card.label}</button>)}</div>}
      {selectedGuideCard&&<div className="local-ai-facts" role="status"><b>{selectedGuideCard.label}</b><p>{selectedGuideCard.answer}</p><small className="muted">Локальная справка · без модели</small></div>}
    </details>}
    <details className="local-ai-optional"><summary>Простой вопрос (без модели)</summary><small>Ответы по встроенным правилам, без интернета.</small><p role="status">{basicReply}</p><form className="row" onSubmit={e=>{e.preventDefault();setBasicReply(basicAssistantReply(basic));setBasic('')}}><input aria-label="Простой вопрос помощнику" value={basic} maxLength={200} onChange={e=>setBasic(e.target.value)} placeholder="Привет, как выбрать модель?"/><button type="submit" className="btn">Ответить</button></form></details>
    <details className="local-ai-optional"><summary>Черновик отчёта об ошибке</summary>
      <select aria-label="Тип проблемы" value={bugKind} onChange={e=>setBugKind(e.target.value as AssistantBugKind)}><option value="performance">Производительность</option><option value="launch">Запуск игры</option><option value="download">Загрузка</option><option value="login">Вход</option><option value="other">Другое</option></select>
      <button className="btn" disabled={!id||busy} onClick={()=>{if(id)void run(async()=>setDraft(await api.draft(id,bugKind)))}}><FileText size={16}/> Создать черновик</button>
      {draft&&<><textarea aria-label="Черновик" rows={6} value={draft} onChange={e=>setDraft(e.target.value)}/><button className="btn" onClick={()=>void navigator.clipboard.writeText(draft).then(()=>setNotice('Черновик скопирован.')).catch(()=>setNotice('Не удалось скопировать.'))}><Copy size={15}/> Копировать вручную</button></>}
    </details>
    <button className="btn" disabled={busy} onClick={()=>void run(async()=>{setManualDownloadConfirm(false);setOffer(null);setFailureId(null);setFailureReport(null);setGuideTopic(null);setGuideCard(null);setState(await api.enable(false));})}>Отключить помощника</button>
   </>}
   </div>
  </section>}
  <button ref={button} className="local-ai-bubble" aria-label={open?'Закрыть помощника':'Открыть локального помощника'} title="Локальный помощник" onClick={()=>open?close():setOpen(true)}>{busy?<Loader2 size={20} className="spin"/>:<Bot size={23}/>}</button>
 </div>;
}
