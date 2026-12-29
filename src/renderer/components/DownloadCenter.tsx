import {useEffect,useLayoutEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {AlertCircle,CheckCircle2,Download,FolderOpen,LoaderCircle,RotateCw,X} from 'lucide-react';
import {useLauncher} from '../store';
import {ErrorReportActions} from './ErrorReportActions';
import {UpdateButton,useUpdateController} from './UpdateBanner';
import {addDownloadEvent,downloadInstanceId,normalizePercent,updateTransfer,type DownloadRecord} from '../../shared/downloadCenter';
import type {ProgressEvent,UpdateState} from '../../shared/types';
const scopeLabels:Record<ProgressEvent['scope'],string>={create:'Сборка',import:'Импорт',launch:'Игра',modrinth:'Моды и ресурсы',assistant:'Локальная модель'};
function formatBytes(n:number){const units=['Б','КБ','МБ','ГБ'];const i=Math.min(3,Math.max(0,Math.floor(Math.log(Math.max(1,n))/Math.log(1024))));return `${(n/1024**i).toLocaleString('ru-RU',{maximumFractionDigits:i===0?0:1})} ${units[i]}`;}
function formatEta(s:number){return s<60?`${s} с`:s<3600?`${Math.ceil(s/60)} мин`:`${(s/3600).toFixed(1)} ч`;}
function DownloadBar({percent}:{percent:number|null}){return <div className={'downloads-progress'+(percent===null?' indeterminate':'')} role="progressbar" aria-label="Ход операции" aria-valuemin={0} aria-valuemax={100} {...(percent===null?{}:{'aria-valuenow':percent})}><span style={percent===null?undefined:{width:percent+'%'}}/></div>;}
function DownloadRow({item,onOpenAssistant}:{item:DownloadRecord;onOpenAssistant:()=>void}){
 const L=useLauncher(), status=item.status,id=downloadInstanceId(item,L.instances.map(i=>i.id));
 return <article className={'download-row '+status}><div className="download-row-icon" aria-label={status==='running'?'В процессе':status==='done'?'Готово':status==='warning'?'Предупреждение':'Ошибка'}>{status==='running'?<LoaderCircle className="spin" size={18}/>:status==='done'?<CheckCircle2 size={18}/>:<AlertCircle size={18}/>}</div>
 <div className="download-row-main"><div className="download-row-top"><strong title={item.title}>{item.title}</strong><small>{status==='running'?(item.percent===null?'В процессе':item.percent+'%'):status==='done'?'Готово':status==='warning'?'Внимание':'Ошибка'}</small></div>
 <small className="muted">{scopeLabels[item.scope]} · {new Date(item.updatedAt).toLocaleTimeString('ru-RU',{hour:'2-digit',minute:'2-digit'})}</small><p className="download-message" title={item.message}>{item.message}</p>
 {status==='error'&&<ErrorReportActions operation={item.scope} message={item.message} assistantFailureId={item.assistantFailureId} onOpenAssistant={onOpenAssistant}/>}
 {status==='running'&&<DownloadBar percent={item.percent}/>}
 {status==='running'&&item.scope==='assistant'&&<button type="button" className="download-row-action" onClick={()=>void window.timor.assistant?.stop().catch(()=>undefined)}>Приостановить</button>}
 {status!=='running'&&id&&<button type="button" className="download-row-action" onClick={()=>void window.timor.instances.openFolder(id).catch(e=>L.toast('error',(e as Error).message))}><FolderOpen size={15}/> Папка сборки</button>}
 {status==='error'&&!id&&<button type="button" className="download-row-action" onClick={()=>void window.timor.system.openLogs().catch(e=>L.toast('error',(e as Error).message))}>Открыть лог</button>}
 </div></article>;
}
function UpdaterRow({update,check,checking}:{update:UpdateState;check:()=>Promise<void>;checking:boolean}){
 const metrics=updateTransfer(update),percent=normalizePercent(update.percent),active=update.status==='downloading';
 const subtitle=update.status==='ready'?'Загружено · готово к установке':active?(percent===null?'Скачивание…':percent+'%'):update.status==='available'?'Доступна новая версия':update.status==='checking'?'Проверяем…':'Не удалось обновиться';
 return <article className={'download-row updater '+(update.status==='error'?'error':update.status==='ready'?'done':'running')}><div className="download-row-icon" aria-hidden>{update.status==='error'?<AlertCircle size={18}/>:update.status==='ready'?<CheckCircle2 size={18}/>:active||update.status==='checking'?<LoaderCircle size={18} className="spin"/>:<Download size={18}/>}</div>
 <div className="download-row-main"><div className="download-row-top"><strong>Обновление лаунчера{update.version?' '+update.version:''}</strong><small>{subtitle}</small></div>{update.message&&<p className="download-message">{update.message}</p>}
 {active&&<><DownloadBar percent={percent}/>{metrics&&<small className="download-metrics">{formatBytes(metrics.transferred)} / {formatBytes(metrics.total)}{metrics.speed!==null&&' · '+formatBytes(metrics.speed)+'/с'}{metrics.etaSeconds!==null&&metrics.etaSeconds>0&&' · ≈ '+formatEta(metrics.etaSeconds)}</small>}</>}
 {update.status==='error'&&<ErrorReportActions operation="launcher" message={update.message}/>}
 <UpdateButton update={update}/>{update.status==='error'&&<button type="button" className="download-row-action" disabled={checking} onClick={()=>void check()}><RotateCw size={14}/> Проверить снова</button>}</div></article>;
}
export function DownloadCenter():JSX.Element{
 const L=useLauncher(),[records,setRecords]=useState<DownloadRecord[]>(()=>L.tasks.reduce<DownloadRecord[]>((rows,e)=>addDownloadEvent(rows,e,Date.now()),[])),{update,check,checking}=useUpdateController(),[open,setOpen]=useState(false);
 const trigger=useRef<HTMLButtonElement>(null),popover=useRef<HTMLDivElement>(null);
 useEffect(()=>window.timor.on.progress(e=>setRecords(rows=>addDownloadEvent(rows,e,Date.now()))),[]);
 const active=records.filter(r=>r.status==='running'),recent=records.filter(r=>r.status!=='running'),count=active.length+Number(update?.status==='downloading');
 const updaterVisible=update&&['available','checking','downloading','ready','error'].includes(update.status);
 const close=()=>{setOpen(false);trigger.current?.focus({preventScroll:true});};
 useLayoutEffect(()=>{if(!open)return;
 const place=()=>{const anchor=trigger.current?.getBoundingClientRect(),panel=popover.current;if(!anchor||!panel)return;panel.style.top=anchor.bottom+7+'px';panel.style.left=Math.max(8,Math.min(anchor.right-panel.offsetWidth,window.innerWidth-panel.offsetWidth-8))+'px';panel.style.maxHeight=Math.max(120,window.innerHeight-anchor.bottom-15)+'px';};place();window.addEventListener('resize',place);
 popover.current?.querySelector<HTMLButtonElement>('button')?.focus({preventScroll:true});
 const outside=(e:MouseEvent)=>{const target=e.target as Node;if(!popover.current?.contains(target)&&!trigger.current?.contains(target))setOpen(false);};
 const key=(e:KeyboardEvent)=>{if(e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();close();}};document.addEventListener('mousedown',outside);window.addEventListener('keydown',key,true);
 return()=>{window.removeEventListener('resize',place);document.removeEventListener('mousedown',outside);window.removeEventListener('keydown',key,true);};},[open]);
 return <><button className="downloads-trigger no-drag" type="button" aria-label={count?`Загрузки, активных: ${count}`:'Загрузки'} title={count?`Загрузки · ${count} в процессе`:'Загрузки'} aria-expanded={open} aria-haspopup="dialog" ref={trigger} onClick={()=>setOpen(v=>!v)}><Download size={19} aria-hidden/>{count>0&&<span className="download-count">{count}</span>}</button>
 {open&&createPortal(<div className="downloads-popover no-drag" role="dialog" aria-label="Центр загрузок" ref={popover}><header className="downloads-head"><div><h2>Загрузки</h2><small className="muted">{count?`В процессе: ${count}`:'Нет активных загрузок'}</small></div><button type="button" className="icon-btn" aria-label="Закрыть загрузки" onClick={close}><X size={17}/></button></header>
 <div className="downloads-list">{updaterVisible&&<UpdaterRow update={update} check={check} checking={checking}/>}
 {active.map(item=><DownloadRow key={item.runId} item={item} onOpenAssistant={close}/>)}
 {recent.length>0&&<><div className="downloads-recent-head"><small>Недавние · этот запуск</small><button type="button" className="link" onClick={()=>setRecords(rows=>rows.filter(r=>r.status==='running'))}>Очистить список</button></div>{recent.map(item=><DownloadRow key={item.runId} item={item} onOpenAssistant={close}/>)}</>}
 {!count&&!recent.length&&!updaterVisible&&<div className="downloads-empty"><Download size={27}/><p>Здесь появятся загрузки игр, модов и обновлений.</p></div>}</div></div>,document.body)}</>;
}
