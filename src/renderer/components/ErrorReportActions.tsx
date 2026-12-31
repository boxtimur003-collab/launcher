import { useState } from 'react';
import { Clipboard } from 'lucide-react';
import { makeErrorReport, type ErrorOperation } from '../../shared/errorReport';
import { safeCrashReport, type CrashDiagnosis } from '../../shared/crashDiagnosis';
import { FailureAssistantButton } from './FailureAssistantButton';
import './error-report.css';

/** Clipboard receives only the exact fixed-literal preview, and only on a user click. */
function ReportPreview({text}:{text:string}):JSX.Element{
  const [notice,setNotice]=useState('');
  const copy=async():Promise<void>=>{
    try{await navigator.clipboard.writeText(text);setNotice('Отчёт скопирован. Отправьте его вручную в нужный чат.');}
    catch{setNotice('Не удалось скопировать. Выделите текст отчёта вручную.');}
  };
  return <details className="error-report">
    <summary>Разобрать ошибку / подготовить отчёт</summary>
    <pre className="error-report-preview" aria-label="Предпросмотр безопасного отчёта">{text}</pre>
    <p className="muted small">Прямая отправка админу недоступна. Скопируйте этот отчёт и отправьте в выбранный вами чат. Ничего не отправляется автоматически.</p>
    <button className="btn" type="button" onClick={()=>void copy()}><Clipboard size={15}/> Скопировать отчёт</button>
    {notice&&<p className="small" role="status">{notice}</p>}
  </details>;
}
export function ErrorReportActions({operation,message,assistantFailureId,onOpenAssistant}:{operation:ErrorOperation;message:unknown;assistantFailureId?:string;onOpenAssistant?:()=>void}):JSX.Element{
  const report=makeErrorReport(operation,message);
  return <div className="error-report-actions">
    <div className="small" aria-label="Причина и следующий шаг"><strong>{report.clue}</strong><p>{report.advice}</p></div>
    <FailureAssistantButton id={assistantFailureId} onOpen={onOpenAssistant}/>
    {!assistantFailureId&&<small className="muted">Qwen: защищённая запись об ошибке недоступна. Есть краткий локальный разбор.</small>}
    <ReportPreview key={report.text} text={report.text}/>
  </div>;
}
export function CrashReportPreview({diagnosis,phase,code}:{diagnosis:CrashDiagnosis;phase:'preflight'|'runtime';code:number|null}):JSX.Element{
  const text=safeCrashReport(diagnosis,phase,code);
  return <ReportPreview key={text} text={text}/>;
}
