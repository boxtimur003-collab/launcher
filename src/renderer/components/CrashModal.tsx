import {FailureAssistantButton} from './FailureAssistantButton';
import { CrashReportPreview } from './ErrorReportActions';
import { useMemo, useState } from 'react';
import { AlertCircle, FileText, FolderOpen, HelpCircle, RefreshCw, Settings2, Wrench } from 'lucide-react';
import { Modal } from './ui';
import { useLauncher, type Launcher } from '../store';
import { analyzeCrash, removeRejectedJvmArg, type CrashSource } from '../../shared/crashDiagnosis';
import {modConflictAdvice,modConflictLabel,modReferenceLabel} from '../../shared/modConflict';
import type { GameExitEvent, InstancePatch } from '../../shared/types';
const SOURCE:Record<CrashSource,string>={preflight:'Проверка перед запуском',console:'Вывод игры','minecraft-log':'Журнал Minecraft','crash-report':'Отчёт о сбое','jvm-report':'Отчёт Java'};
function CrashDetails({L,crash}:{L:Launcher;crash:GameExitEvent}):JSX.Element{
 const instance=L.instances.find(i=>i.id===crash.instanceId),name=instance?.name??crash.instanceId;
 const diagnosis=useMemo(()=>crash.diagnosis??analyzeCrash({code:crash.code,signal:crash.signal,lines:crash.tail.map(text=>({source:'console',text}))}),[crash]);
 const [confirm,setConfirm]=useState(false),[busy,setBusy]=useState(false),[note,setNote]=useState(''),[undo,setUndo]=useState<InstancePatch|null>(null),[applied,setApplied]=useState(false);
 const running=L.running.has(crash.instanceId),fix=diagnosis.fix;
 let proposal:{patch:InstancePatch;undo:InstancePatch;label:string;description:string}|null=null;
 if(instance&&!running&&!applied&&fix?.kind==='memory'&&(instance.ramMb??L.settings?.ramMb)===fix.fromMb&&!/(?:^|\s|")-Xmx/i.test(instance.jvmArgs??'')){
  proposal={patch:{ramMb:fix.toMb},undo:{ramMb:instance.ramMb},label:`Увеличить память до ${fix.toMb} МБ`,description:`Только для этой сборки: ${fix.fromMb} → ${fix.toMb} МБ. Общие настройки и файлы игры останутся без изменений.`};
 }else if(instance&&!running&&!applied&&fix?.kind==='remove-jvm-option'){
  const current=instance.jvmArgs??'',next=removeRejectedJvmArg(current,fix.option);
  if(next!==null)proposal={patch:{jvmArgs:next},undo:{jvmArgs:current},label:'Убрать ошибочный параметр Java',description:`Удалить только «${fix.option}» из дополнительных аргументов сборки. Остальные параметры, миры и моды не меняются.`};
 }
 const action=async(fn:()=>Promise<unknown>,message?:string):Promise<void>=>{try{await fn();if(message)setNote(message);}catch(e){setNote(`Не удалось выполнить: ${(e as Error).message}`)}};
 const apply=async():Promise<void>=>{if(!proposal||busy||!confirm)return;const change=proposal;setBusy(true);try{
  await window.timor.instance.update(crash.instanceId,change.patch);await L.refresh();setApplied(true);setUndo(change.undo);setConfirm(false);setNote('Исправление сохранено. Теперь можно попробовать запустить игру снова.');
 }catch(e){setNote(`Не удалось сохранить исправление: ${(e as Error).message}`)}finally{setBusy(false)}};
 const restore=async():Promise<void>=>{if(!undo||busy||running)return;setBusy(true);try{
  await window.timor.instance.update(crash.instanceId,undo);await L.refresh();setUndo(null);setApplied(false);setNote('Предыдущие настройки восстановлены.');
 }catch(e){setNote(`Не удалось отменить изменение: ${(e as Error).message}`)}finally{setBusy(false)}};
 const mark=diagnosis.confidence==='clear'?(crash.phase==='preflight'?'Выявлено при подготовке':'Явный признак в журнале'):diagnosis.confidence==='likely'?'Вероятная причина':'Недостаточно данных';
 const global=['java-start','java-version','native-memory'].includes(diagnosis.kind),mod=['missing-dependency','mod-version','duplicate-mod','mod-conflict','damaged-file'].includes(diagnosis.kind);
 return <Modal title={`${crash.phase==='preflight'?'Не удалось подготовить запуск':'Сбой Minecraft'} · ${name}`} onClose={L.closeCrash} wide footer={<div className="crash-footer">
  <button className="btn" onClick={L.closeCrash}>Закрыть</button>{instance&&<button className="btn primary" disabled={busy||running} onClick={()=>{L.closeCrash();void L.play(crash.instanceId)}}><RefreshCw size={16}/> Запустить снова</button>}
 </div>}>
  <section className="crash-summary" data-confidence={diagnosis.confidence}><div className="crash-title"><span className="crash-badge">{diagnosis.confidence==='unknown'?<HelpCircle size={20}/>:<AlertCircle size={20}/>}</span><div><small>{mark}</small><h3>{diagnosis.title}</h3></div></div><p>{diagnosis.explanation}</p><small className="crash-exit">{crash.phase==='preflight'?'Minecraft ещё не был запущен':`Код выхода: ${crash.code??crash.signal??'не получен'}`}</small></section>
  {!!diagnosis.modIssues?.length&&<section className="crash-section" aria-label="Какие моды мешают запуску"><h3>Какие моды мешают запуску</h3>
   {diagnosis.modIssues.map((issue,i)=><div className="crash-evidence" key={i} style={{overflowWrap:'anywhere'}}>
    <small>{modConflictLabel(issue)}</small><strong>{modReferenceLabel(issue.mod)}{issue.mod.version?' · '+issue.mod.version:''}</strong>
    {issue.dependency&&<span>Зависимость / другой мод: <b>{modReferenceLabel(issue.dependency)}</b></span>}
    {issue.required&&<span>{issue.kind==='incompatible'?'Конфликтует с:':'Требуется:'} <b>{issue.required}</b></span>}
    {!!issue.files?.length&&<div>Файлы: {issue.files.map((file,index)=><div key={index}>{file}</div>)}</div>}
    {issue.kind==='missing'?<span>Сейчас: <b>не установлено</b></span>:issue.installed?<span>Сейчас: <b>{issue.installed}</b></span>:issue.kind==='version'?<span>Сейчас: номер версии в журнале не указан</span>:null}
    <span>{modConflictAdvice(issue)}</span>
   </div>)}
   {diagnosis.modIssues.length===8&&<small>Показано до 8 отдельных проблем из журнала. Полный вывод доступен ниже.</small>}
  </section>}
  <section className="crash-section"><h3>Что можно сделать</h3><ol>{(diagnosis.modIssues?.length?diagnosis.steps.slice(-1):diagnosis.steps).map(step=><li key={step}>{step}</li>)}</ol>
    {instance&&<div className="crash-actions"><FailureAssistantButton id={crash.assistantFailureId} onOpen={L.closeCrash}/><button className="btn" onClick={()=>{L.closeCrash();L.openDetails(instance.id)}}><Settings2 size={16}/> Настройки сборки</button>
    {global&&<button className="btn" onClick={()=>{L.closeCrash();L.setPage('settings')}}><Settings2 size={16}/> Общая Java</button>}
    {mod&&<button className="btn" onClick={()=>void action(()=>window.timor.instance.openSub(instance.id,'mods'))}><FolderOpen size={16}/> Папка модов</button>}</div>}
  </section>
  {proposal&&<section className="crash-suggestion"><h3><Wrench size={17}/> Возможное исправление</h3>
   {!confirm?<button className="btn primary" onClick={()=>setConfirm(true)}>{proposal.label}</button>:<><p>{proposal.description}</p><div className="crash-actions"><button className="btn primary" disabled={busy} onClick={()=>void apply()}>{busy?'Применяю…':'Применить'}</button><button className="btn" disabled={busy} onClick={()=>setConfirm(false)}>Отмена</button></div></>}
  </section>}
  {note&&<div className="crash-feedback" role="status">{note}{undo&&<button className="btn" disabled={busy||running} onClick={()=>void restore()}>Отменить исправление</button>}</div>}
  {diagnosis.evidence.length>0&&<details className="crash-raw"><summary>Почему такой вывод (строки журнала)</summary>{diagnosis.evidence.map((line,i)=><div className="crash-evidence" key={i}><small>{SOURCE[line.source]}</small><code>{line.text}</code></div>)}</details>}
  <details className="crash-raw"><summary><FileText size={17}/> {crash.phase==='preflight'?'Локальные подробности подготовки':'Последние строки вывода игры'} (могут содержать личные данные)</summary><pre className="logbox">{crash.tail.length?crash.tail.join('\n'):'Нет строк вывода.'}</pre></details>
  <div className="crash-actions"><CrashReportPreview diagnosis={diagnosis} phase={crash.phase??'runtime'} code={crash.code}/>{instance&&<><button className="btn" onClick={()=>void action(()=>window.timor.instance.openSub(instance.id,'logs'))}><FolderOpen size={16}/> Журнал игры</button>
   <button className="btn" onClick={()=>void action(()=>window.timor.instance.openSub(instance.id,'crash-reports'))}><FolderOpen size={16}/> Отчёты о сбоях</button>
   {diagnosis.evidence.some(line=>line.source==='jvm-report')&&<button className="btn" onClick={()=>void action(()=>window.timor.instances.openFolder(instance.id))}><FolderOpen size={16}/> Отчёт Java в папке сборки</button>}</>}
   <button className="btn" onClick={()=>void action(()=>window.timor.system.openLogs())}><FolderOpen size={16}/> Журнал лаунчера</button>
  </div>
 </Modal>;
}
export function CrashModal():JSX.Element|null{const L=useLauncher();return L.crash?<CrashDetails key={L.crash.instanceId} L={L} crash={L.crash}/>:null;}
