import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Trash2 } from 'lucide-react';
import { motionEnabled } from './ChatContextMenu';
export function ChatConfirm({
  title,
  description,
  confirmLabel = 'Удалить',
  onCancel,
  onConfirm,
}: {
  title: string;
  description: string;
  confirmLabel?: string;
  onCancel(): void;
  onConfirm(): void;
}): JSX.Element {
  const cancel = useRef<HTMLButtonElement>(null),
    confirm = useRef<HTMLButtonElement>(null),
    previous = useRef(document.activeElement as HTMLElement | null),
    timer = useRef<number>(),
    closing = useRef(false);
  const cb = useRef({ onCancel, onConfirm });
  cb.current = { onCancel, onConfirm };
  const [leaving, setLeaving] = useState(false);
  const finish = (yes: boolean) => {
    if (closing.current) return;
    closing.current = true;
    const done = () => {
      if (yes) cb.current.onConfirm();
      else {
        cb.current.onCancel();
        if (previous.current?.isConnected) previous.current.focus({ preventScroll: true });
      }
    };
    if (motionEnabled()) {
      setLeaving(true);
      timer.current = window.setTimeout(done, 140);
    } else done();
  };
  const ref = useRef(finish);
  ref.current = finish;
  useEffect(() => {
    cancel.current?.focus();
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        ref.current(false);
      }
      if (e.key === 'Tab') {
        e.preventDefault();
        (document.activeElement === cancel.current ? confirm.current : cancel.current)?.focus();
      }
    };
    window.addEventListener('keydown', key, true);
    return () => {
      window.removeEventListener('keydown', key, true);
      window.clearTimeout(timer.current);
    };
  }, []);
  return createPortal(
    <div
      className={'chat-confirm-back' + (leaving ? ' closing' : '')}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) finish(false);
      }}
    >
      <div
        role="alertdialog"
        aria-modal="true"
        aria-label={title}
        className={'chat-confirm-card' + (leaving ? ' closing' : '')}
      >
        <div className="chat-confirm-icon">
          <Trash2 size={26} />
        </div>
        <h2>{title}</h2>
        <p>{description}</p>
        <div className="chat-confirm-actions">
          <button ref={cancel} type="button" className="btn" onClick={() => finish(false)}>
            Отмена
          </button>
          <button ref={confirm} type="button" className="btn danger" onClick={() => finish(true)}>
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
