/**
 * Сворачивающийся раздел настроек. По умолчанию свёрнут, открывается и закрывается плавно.
 * Содержимое создаётся при первом открытии (так раздел со звонками не просит микрофон, пока его не открыли).
 */
import { useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';
import { AdminBadge } from './AdminBadge';

export function Fold(props: {
  title: string;
  hint?: string;
  children: ReactNode;
  defaultOpen?: boolean;
  adminOnly?:boolean;
}): JSX.Element {
  const [open, setOpen] = useState(props.defaultOpen === true);
  const [seen, setSeen] = useState(props.defaultOpen === true);
  const id = useId();
  const bodyRef=useRef<HTMLDivElement>(null);
  useLayoutEffect(()=>{if(bodyRef.current)bodyRef.current.inert=!open;},[open]);
  return (
    <section className={`card fold${open ? ' open' : ''}`}>
      <button
        type="button"
        className="fold-head"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => {
          setSeen(true);
          setOpen((o) => !o);
        }}
      >
        <span className="fold-title">{props.title}{props.adminOnly&&<AdminBadge/>}</span>
        {props.hint && <small className="muted fold-hint">{props.hint}</small>}
        <ChevronDown size={18} className="fold-chevron" />
      </button>
      <div ref={bodyRef} id={id} className="fold-body" role="region" aria-hidden={!open}>
        <div className="fold-inner">{seen && <div className="fold-content">{props.children}</div>}</div>
      </div>
    </section>
  );
}
