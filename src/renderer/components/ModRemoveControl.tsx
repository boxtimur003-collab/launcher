import { useEffect, useRef, useState } from 'react';
import { Trash2, X } from 'lucide-react';
import '../styles/mod-remove-control.css';

/** A deliberate second action is required before permanently removing a file. */
export function ModRemoveControl({ fileName, disabled, onRemove }: {
  fileName: string;
  disabled: boolean;
  onRemove: () => void;
}): JSX.Element {
  const [confirming, setConfirming] = useState(false);
  const armed = useRef(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const cancelButton = useRef<HTMLButtonElement>(null);
  const restoreFocus = useRef(false);
  const cancel = (): void => {
    armed.current = false;
    restoreFocus.current = true;
    setConfirming(false);
  };
  useEffect(() => {
    if (disabled) {
      armed.current = false;
      setConfirming(false);
    }
  }, [disabled]);
  useEffect(() => {
    if (confirming && !disabled) cancelButton.current?.focus();
    else if (!confirming && restoreFocus.current) {
      restoreFocus.current = false;
      if (!disabled) trigger.current?.focus();
    }
  }, [confirming, disabled]);
  if (!confirming) return <button ref={trigger} type="button" className="icon-btn danger" title="Удалить мод"
    aria-label={`Удалить мод ${fileName}`} disabled={disabled} onClick={() => {
      if (!disabled) { armed.current = true; setConfirming(true); }
    }}><Trash2 size={15}/></button>;

  // Keep Cancel on the original trash-button side, so a hasty double click
  // cannot accidentally confirm deletion at the same pointer position.
  return <div className="mod-remove-confirm" role="group" aria-label={`Подтверждение удаления ${fileName}`} onKeyDown={event => {
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); cancel(); }
  }}>
    <button type="button" className="btn danger" title={`Удалить файл ${fileName} без корзины`}
      aria-label={`Подтвердить удаление ${fileName}`} disabled={disabled} onClick={() => {
        if (disabled || !armed.current) return;
        cancel();
        onRemove();
      }}>Удалить</button>
    <button ref={cancelButton} type="button" className="icon-btn" title="Отменить удаление"
      aria-label={`Отменить удаление ${fileName}`} onClick={cancel}><X size={15}/></button>
  </div>;
}
