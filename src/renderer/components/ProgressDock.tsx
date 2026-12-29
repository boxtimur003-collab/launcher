import {ErrorReportActions} from './ErrorReportActions';
import { AlertTriangle, CheckCircle2, Loader2, X } from 'lucide-react';
import { useLauncher } from '../store';

export function ProgressDock(): JSX.Element {
  const L = useLauncher();
  return (
    <>
      <div className="dock" aria-live="polite">
        {L.tasks.map((t) => (
          <div key={t.key} className={`task ${t.status}`}>
            <div className="task-head">
              {t.status === 'running' && <Loader2 size={16} className="spin" />}
              {t.status === 'done' && <CheckCircle2 size={16} />}
              {(t.status === 'error' || t.status === 'warning') && <AlertTriangle size={16} />}
              <b>{t.title}</b>
              {t.status !== 'running' && (
                <button
                  className="icon-btn"
                  onClick={() => L.dismissTask(t.key)}
                  aria-label="Скрыть"
                >
                  <X size={14} />
                </button>
              )}
            </div>
            <p>{t.message}</p>
            {t.status==='error'&&<ErrorReportActions operation={t.scope} message={t.message} assistantFailureId={t.assistantFailureId}/>}
            {t.status === 'running' && (
              <div className={`bar${t.percent === null ? ' indeterminate' : ''}`}>
                <span style={{ width: `${Math.round(t.percent ?? 0)}%` }} />
              </div>
            )}
          </div>
        ))}
      </div>
      <div className="toasts" aria-live="assertive">
        {L.toasts.map((t) => (
          <div key={t.id} className={`toast ${t.kind}`}>
            {t.kind==='error'?<>
              <div className="error-toast-head"><b>Ошибка</b><button type="button" className="icon-btn" aria-label="Скрыть ошибку" onClick={()=>L.dismissToast(t.id)}><X size={14}/></button></div>
              <p>{t.text}</p>
              <ErrorReportActions operation={t.operation??'launcher'} message={t.text}/>
            </>:t.text}
          </div>
        ))}
      </div>
    </>
  );
}
