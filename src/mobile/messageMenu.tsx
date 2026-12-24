import { useEffect, useLayoutEffect, useRef, useState, type HTMLAttributes } from 'react';
import { createPortal } from 'react-dom';
import { Trash2 } from 'lucide-react';

export interface MobileMessageAction {
  label: string;
  icon: JSX.Element;
  danger?: boolean;
  run(): void;
}

type Point = { x: number; y: number };
type Press = Point & { id: number; at: number; opened: boolean; moved: boolean };
const HOLD_MS = 420;
const MOVE_PX = 12;
const interactive = (target: EventTarget | null): boolean =>
  target instanceof Element && Boolean(target.closest('a[download],button,input,textarea,select,video,audio,iframe,[contenteditable="true"],[role="button"],.att-voice,.att-circle-box'));

/** Keep the original hold from being misinterpreted as a tap or an outside click on the portal. */
export function useMobileMessagePress(enabled: boolean, open: (x: number, y: number) => void): HTMLAttributes<HTMLDivElement> {
  const opening = useRef(open);
  opening.current = open;
  const active = useRef<Press | null>(null);
  const recent = useRef<Press | null>(null);
  const timer = useRef(0);
  const cleanup = useRef<() => void>(() => undefined);
  const swallow = useRef(false);

  const clearTimer = (): void => window.clearTimeout(timer.current);
  const stop = (moved = false, preserve = false): void => {
    clearTimer();
    const p = active.current;
    if (p) {
      p.moved ||= moved;
      if (preserve || p.opened) recent.current = p;
    }
    active.current = null;
    cleanup.current();
    cleanup.current = () => undefined;
  };
  const show = (p: Press): void => {
    if (p.opened || p.moved) return;
    clearTimer();
    p.opened = true;
    recent.current = p;
    swallow.current = true;
    opening.current(p.x, p.y);
  };
  const moved = (p: Press, x: number, y: number): void => {
    if (Math.hypot(x - p.x, y - p.y) > MOVE_PX) {
      p.moved = true;
      if (!p.opened) stop(true, true);
    }
  };

  const begin = (id: number, x: number, y: number, touchFallback = false): void => {
    stop();
    swallow.current = false;
    recent.current = null;
    const p: Press = { id, x, y, at: Date.now(), opened: false, moved: false };
    active.current = p;
    const cancel = (): void => stop(true, true);
    const scroll = (): void => { if (!p.opened) cancel(); };
    const pointerDown = (e: PointerEvent): void => { if (e.pointerId !== id) cancel(); };
    const pointerMove = (e: PointerEvent): void => { if (e.pointerId === id) moved(p, e.clientX, e.clientY); };
    const pointerUp = (e: PointerEvent): void => { if (e.pointerId === id) stop(false, true); };
    // Some WebViews cancel the pointer just before dispatching native contextmenu. Retain the
    // stationary press briefly so contextmenu can still open the app menu, never after a drag.
    const pointerCancel = (e: PointerEvent): void => { if (e.pointerId === id) stop(Date.now() - p.at < 320, true); };
    const touchMove = (e: TouchEvent): void => {
      if (e.touches.length !== 1) return cancel();
      const t = e.touches[0];
      if (t) moved(p, t.clientX, t.clientY);
    };
    const touchEnd = (): void => stop(false, true);
    if (touchFallback) {
      document.addEventListener('touchmove', touchMove, { capture: true, passive: true });
      document.addEventListener('touchend', touchEnd, true);
      document.addEventListener('touchcancel', touchEnd, true);
    } else {
      document.addEventListener('pointerdown', pointerDown, true);
      document.addEventListener('pointermove', pointerMove, true);
      document.addEventListener('pointerup', pointerUp, true);
      document.addEventListener('pointercancel', pointerCancel, true);
    }
    document.addEventListener('scroll', scroll, true);
    window.addEventListener('blur', cancel);
    cleanup.current = () => {
      document.removeEventListener('pointerdown', pointerDown, true);
      document.removeEventListener('pointermove', pointerMove, true);
      document.removeEventListener('pointerup', pointerUp, true);
      document.removeEventListener('pointercancel', pointerCancel, true);
      document.removeEventListener('touchmove', touchMove, true);
      document.removeEventListener('touchend', touchEnd, true);
      document.removeEventListener('touchcancel', touchEnd, true);
      document.removeEventListener('scroll', scroll, true);
      window.removeEventListener('blur', cancel);
    };
    timer.current = window.setTimeout(() => { if (active.current === p) show(p); }, HOLD_MS);
  };
  useEffect(() => {
    if (!enabled) {
      window.clearTimeout(timer.current);
      active.current = null;
      cleanup.current();
    }
    return () => {
      window.clearTimeout(timer.current);
      active.current = null;
      cleanup.current();
    };
  }, [enabled]);

  return {
    onPointerDown: (e) => {
      if (!enabled || !e.isPrimary) return;
      swallow.current = false;
      recent.current = null;
      if (e.button !== 0 || interactive(e.target)) return;
      begin(e.pointerId, e.clientX, e.clientY);
    },
    onTouchStart: (e) => {
      if (typeof PointerEvent !== 'undefined') return;
      if (!enabled || e.touches.length !== 1) return;
      swallow.current = false;
      recent.current = null;
      if (interactive(e.target)) return;
      const t = e.touches[0];
      if (t) begin(t.identifier, t.clientX, t.clientY, true);
    },
    onTouchMove: (e) => { if (active.current?.opened) e.stopPropagation(); },
    onTouchEnd: undefined,
    onTouchCancel: undefined,
    onContextMenu: (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (!enabled || interactive(e.target)) return;
      const p = active.current ?? recent.current;
      if (p && Date.now() - p.at < 1600) {
        if (p.moved || p.opened) return;
        if (Date.now() - p.at >= 320) show(p);
        return;
      }
      opening.current(e.clientX, e.clientY);
    },
    onClickCapture: (e) => {
      if (!swallow.current || !enabled) return;
      swallow.current = false;
      e.preventDefault();
      e.stopPropagation();
    },
  };
}

/** A mobile-only portal, independent of the desktop context menu. */
export function MobileMessageMenu(props: {
  x: number;
  y: number;
  mine?: string;
  reactions: readonly string[];
  onReact?: (e: string) => void;
  actions: MobileMessageAction[];
  onClose(): void;
}): JSX.Element {
  const [confirm, setConfirm] = useState<MobileMessageAction | null>(null);
  const panel = useRef<HTMLDivElement>(null);
  const freshPress = useRef(false);
  const callback = useRef(props);
  callback.current = props;
  const finished = useRef(false);
  const [position, setPosition] = useState({ left: 8, top: 8, maxHeight: 440, origin: 'center center' });

  useLayoutEffect(() => {
    const place = (): void => {
      const el = panel.current;
      if (!el) return;
      const viewport = window.visualViewport;
      const leftEdge = (viewport?.offsetLeft ?? 0) + 8;
      const topEdge = (viewport?.offsetTop ?? 0) + 8;
      const rightEdge = (viewport?.offsetLeft ?? 0) + (viewport?.width ?? window.innerWidth) - 8;
      const bottomEdge = (viewport?.offsetTop ?? 0) + (viewport?.height ?? window.innerHeight) - 8;
      const w = Math.min(el.offsetWidth, rightEdge - leftEdge);
      const h = Math.min(el.scrollHeight, bottomEdge - topEdge);
      const left = Math.max(leftEdge, Math.min(confirm ? (leftEdge + rightEdge - w) / 2 : props.x - w / 2, rightEdge - w));
      const above = props.y + h + 14 > bottomEdge;
      const top = Math.max(topEdge, Math.min(confirm ? (topEdge + bottomEdge - h) / 2 : (above ? props.y - h - 12 : props.y + 12), bottomEdge - h));
      setPosition({ left, top, maxHeight: bottomEdge - topEdge, origin: confirm ? 'center center' : `center ${above ? 'bottom' : 'top'}` });
    };
    place();
    window.addEventListener('resize', place);
    window.visualViewport?.addEventListener('resize', place);
    window.visualViewport?.addEventListener('scroll', place);
    return () => {
      window.removeEventListener('resize', place);
      window.visualViewport?.removeEventListener('resize', place);
      window.visualViewport?.removeEventListener('scroll', place);
    };
  }, [props.x, props.y, props.actions.length, props.onReact, confirm]);

  useEffect(() => {
    const close = (e: Event): void => {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (confirm) setConfirm(null);
      else callback.current.onClose();
    };
    const key = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') close(e);
      if (e.key !== 'Tab') return;
      const buttons = panel.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)');
      if (!buttons?.length) return;
      const first = buttons[0]!, last = buttons[buttons.length - 1]!;
      if (!panel.current?.contains(document.activeElement)) {
        e.preventDefault(); first.focus(); return;
      }
      if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      else if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    };
    window.addEventListener('keydown', key, true);
    window.addEventListener('timor-back', close, true);
    return () => {
      window.removeEventListener('keydown', key, true);
      window.removeEventListener('timor-back', close, true);
    };
  }, [confirm]);

  const execute = (run: () => void): void => {
    if (finished.current) return;
    finished.current = true;
    try { run(); } finally { props.onClose(); }
  };
  return createPortal(
    <div
      className="mobile-msg-overlay"
      onPointerDownCapture={() => { freshPress.current = true; }}
      onPointerCancelCapture={() => { freshPress.current = false; }}
      onTouchStartCapture={() => { if (typeof PointerEvent === 'undefined') freshPress.current = true; }}
      onTouchStart={(e) => e.stopPropagation()}
      onTouchMove={(e) => e.stopPropagation()}
      onTouchEnd={(e) => e.stopPropagation()}
      onTouchCancel={(e) => e.stopPropagation()}
      onClickCapture={(e) => {
        const fromKeyboard = e.detail === 0 && e.target === document.activeElement;
        if (!freshPress.current && !fromKeyboard) { e.preventDefault(); e.stopPropagation(); }
        freshPress.current = false;
      }}
      onClick={(e) => { if (e.target === e.currentTarget) props.onClose(); }}
      onContextMenu={(e) => { e.preventDefault(); e.stopPropagation(); }}
    >
      <div
        ref={panel}
        className={`mobile-msg-panel${confirm ? ' confirming' : ''}`}
        style={{ left: position.left, top: position.top, maxHeight: position.maxHeight, transformOrigin: position.origin }}
        role="dialog"
        aria-modal="true"
        aria-label={confirm ? 'Удалить сообщение?' : 'Действия с сообщением'}
        tabIndex={-1}
      >
        {confirm ? (
          <section className="mobile-msg-confirm" key="confirm">
            <span className="mobile-msg-confirm-icon"><Trash2 size={26} /></span>
            <strong>Удалить сообщение?</strong>
            <p>Сообщение исчезнет из переписки.</p>
            <div className="mobile-msg-confirm-actions">
              <button type="button" onClick={() => setConfirm(null)}>Отмена</button>
              <button type="button" className="destructive" onClick={() => execute(confirm.run)}>Удалить</button>
            </div>
          </section>
        ) : (
          <div className="mobile-msg-actions" key="actions">
            {props.onReact && <div className="mobile-msg-reactions">
              {props.reactions.map((e) => <button type="button" key={e} className={props.mine === e ? 'on' : ''} aria-label={`Реакция ${e}`} onClick={() => execute(() => props.onReact?.(e))}>{e}</button>)}
            </div>}
            {props.actions.map((a) => <button type="button" key={a.label} className={`mobile-msg-action${a.danger ? ' destructive' : ''}`} onClick={() => a.danger ? setConfirm(a) : execute(a.run)}>{a.icon}<span>{a.label}</span></button>)}
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}
