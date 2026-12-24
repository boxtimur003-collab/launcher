import { useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { menuPosition } from '../../shared/contextMenu';
import './chatContext.css';
export interface ChatMenuAction {
  label: string;
  icon: ReactNode;
  run(): void;
  danger?: boolean;
  disabled?: boolean;
  separator?: boolean;
}
export interface MenuPoint {
  x: number;
  y: number;
  anchor: HTMLElement;
}
export function motionEnabled() {
  return (
    document.documentElement.dataset.motion !== 'off' &&
    !window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}
export function menuPoint(e: {
  clientX: number;
  clientY: number;
  currentTarget: HTMLElement;
}): MenuPoint {
  const r = e.currentTarget.getBoundingClientRect();
  return { x: e.clientX || r.left + 14, y: e.clientY || r.top + 14, anchor: e.currentTarget };
}
export function keyboardMenu(e: KeyboardEvent<HTMLElement>, open: (point: MenuPoint) => void) {
  if (e.key !== 'ContextMenu' && !(e.shiftKey && e.key === 'F10')) return;
  e.preventDefault();
  e.stopPropagation();
  const r = e.currentTarget.getBoundingClientRect();
  open({ x: r.left + 14, y: r.top + 14, anchor: e.currentTarget });
}
export function ChatContextMenu({
  point,
  label,
  actions,
  reactions,
  onClose,
}: {
  point: MenuPoint;
  label: string;
  actions: ChatMenuAction[];
  reactions?: { choices: string[]; active?: string; choose(e: string): void };
  onClose(): void;
}): JSX.Element {
  const panel = useRef<HTMLDivElement>(null),
    closeRef = useRef(onClose),
    closing = useRef(false),
    timer = useRef<number>();
  closeRef.current = onClose;
  const [leaving, setLeaving] = useState(false);
  const close = (action?: () => void) => {
    if (closing.current) return;
    closing.current = true;
    const done = () => {
      closeRef.current();
      if (point.anchor.isConnected) point.anchor.focus({ preventScroll: true });
      action?.();
    };
    if (motionEnabled()) {
      setLeaving(true);
      timer.current = window.setTimeout(done, 140);
    } else done();
  };
  const dismiss = useRef(close);
  dismiss.current = close;
  const { x, y } = point;
  useLayoutEffect(() => {
    const el = panel.current;
    if (!el) return;
    const place = () => {
      const p = menuPosition(
        x,
        y,
        el.offsetWidth,
        el.offsetHeight,
        window.innerWidth,
        window.innerHeight,
      );
      el.style.left = p.left + 'px';
      el.style.top = p.top + 'px';
    };
    place();
    const available = () =>
      Array.from(el.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not(:disabled)'));
    available()[0]?.focus({ preventScroll: true });
    const key = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        dismiss.current();
        return;
      }
      if (
        !['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight', 'Home', 'End', 'Tab'].includes(e.key)
      )
        return;
      e.preventDefault();
      e.stopPropagation();
      const a = available(),
        i = a.indexOf(document.activeElement as HTMLButtonElement);
      if (!a.length) return;
      const step =
        e.key === 'ArrowUp' || e.key === 'ArrowLeft' || (e.key === 'Tab' && e.shiftKey) ? -1 : 1;
      const n =
        e.key === 'Home' ? 0 : e.key === 'End' ? a.length - 1 : (i + step + a.length) % a.length;
      a[n]?.focus({ preventScroll: true });
    };
    window.addEventListener('keydown', key, true);
    window.addEventListener('resize', place);
    return () => {
      window.removeEventListener('keydown', key, true);
      window.removeEventListener('resize', place);
      window.clearTimeout(timer.current);
    };
  }, [x, y]);
  return createPortal(
    <div
      className={'chat-context-back' + (leaving ? ' closing' : '')}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) {
          e.preventDefault();
          dismiss.current();
        }
      }}
      onContextMenu={(e) => {
        e.preventDefault();
        if (e.target === e.currentTarget) dismiss.current();
      }}
    >
      <div
        role="menu"
        aria-label={label}
        ref={panel}
        className={'chat-context-menu' + (leaving ? ' closing' : '')}
        onContextMenu={(e) => {
          e.preventDefault();
          e.stopPropagation();
        }}
      >
        <div className="chat-context-label">{label}</div>
        {reactions && (
          <div className="chat-context-reactions" role="group" aria-label="Реакции">
            {reactions.choices.map((e) => (
              <button
                type="button"
                key={e}
                role="menuitem"
                className={reactions.active === e ? 'on' : ''}
                aria-label={'Реакция ' + e}
                tabIndex={-1}
                onClick={() => close(() => reactions.choose(e))}
              >
                {e}
              </button>
            ))}
          </div>
        )}
        {actions.map((a) => (
          <div role="none" key={a.label}>
            {(a.separator || a.danger) && <div className="chat-context-divider" role="separator" />}
            <button
              type="button"
              role="menuitem"
              tabIndex={-1}
              className={'chat-context-item' + (a.danger ? ' danger' : '')}
              disabled={a.disabled || leaving}
              onClick={() => close(a.run)}
            >
              {a.icon}
              <span>{a.label}</span>
            </button>
          </div>
        ))}
      </div>
    </div>,
    document.body,
  );
}
