import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import './dropdown.css';

const EXIT_MS = 140;
const shouldAnimate = (): boolean =>
  document.documentElement.dataset.motion !== 'off' &&
  !window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Portal anchored to its trigger, with a measured available area and a non-interactive exit. */
export function Dropdown({
  className,
  label,
  trigger,
  children,
}: {
  className: string;
  label: string;
  trigger: ReactNode;
  children: (close: () => void) => ReactNode;
}): JSX.Element {
  const [phase, setPhase] = useState<'closed' | 'open' | 'closing'>('closed');
  const current = useRef(phase);
  current.current = phase;
  const [positioned, setPositioned] = useState(false);
  const naming = useId();
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const restoreFocus = useRef(false);
  const focusOnOpen = useRef(false);
  const timer = useRef<number>();
  const open = phase === 'open';
  const mounted = phase !== 'closed';

  const close = (restore = true): void => {
    if (current.current !== 'open') return;
    restoreFocus.current = restore;
    current.current = shouldAnimate() ? 'closing' : 'closed';
    setPhase(current.current);
    const finish = (): void => {
      current.current = 'closed';
      setPhase('closed');
      setPositioned(false);
      if (
        restoreFocus.current &&
        button.current?.isConnected &&
        (document.activeElement === document.body || menu.current?.contains(document.activeElement))
      )
        button.current.focus({ preventScroll: true });
    };
    if (current.current === 'closing') timer.current = window.setTimeout(finish, EXIT_MS);
    else finish();
  };
  const closer = useRef(close);
  closer.current = close;

  const start = (keyboard = false): void => {
    window.clearTimeout(timer.current);
    focusOnOpen.current = keyboard;
    restoreFocus.current = false;
    current.current = 'open';
    setPhase('open');
  };

  useLayoutEffect(() => {
    if (!mounted || !button.current || !menu.current) return;
    const b = button.current,
      m = menu.current;
    const position = (): void => {
      const r = b.getBoundingClientRect();
      const below = Math.max(0, window.innerHeight - r.bottom - 14);
      const above = Math.max(0, r.top - 14);
      const up = below < Math.min(m.scrollHeight, 300) && above > below;
      m.dataset.side = up ? 'top' : 'bottom';
      m.style.maxHeight = `${Math.min(420, up ? above : below)}px`;
      const left = Math.max(8, Math.min(r.left, window.innerWidth - m.offsetWidth - 8));
      m.style.left = `${left}px`;
      m.style.top = up ? '' : `${r.bottom + 6}px`;
      m.style.bottom = up ? `${window.innerHeight - r.top + 6}px` : '';
      m.style.transformOrigin = `${Math.max(14, Math.min(m.offsetWidth - 14, r.left + r.width / 2 - left))}px ${up ? 'bottom' : 'top'}`;
    };
    position();
    setPositioned(true);
    window.addEventListener('resize', position);
    const resize = new ResizeObserver(position);
    resize.observe(b);
    resize.observe(m);
    // React content may grow after loading data; without closing/reopening it will be reclamped.
    return () => {
      resize.disconnect();
      window.removeEventListener('resize', position);
    };
  }, [mounted]);

  useLayoutEffect(() => {
    if (open && positioned && focusOnOpen.current) {
      focusOnOpen.current = false;
      menu.current
        ?.querySelector<HTMLElement>('button:not(:disabled), input:not(:disabled), [tabindex="0"]')
        ?.focus({ preventScroll: true });
    }
    if (menu.current) menu.current.inert = !open;
  }, [open, positioned]);

  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent): void => {
      const target = e.target as Node;
      if (!menu.current?.contains(target) && !button.current?.contains(target))
        closer.current(false);
    };
    const focus = (e: FocusEvent): void => {
      const target = e.target as Node;
      if (!menu.current?.contains(target) && !button.current?.contains(target))
        closer.current(false);
    };
    const key = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        closer.current(true);
      }
    };
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('focusin', focus, true);
    window.addEventListener('keydown', key, true);
    return () => {
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('focusin', focus, true);
      window.removeEventListener('keydown', key, true);
    };
  }, [open]);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  return (
    <>
      <button
        ref={button}
        type="button"
        className={className + ' dropdown-trigger'}
        aria-label={label}
        aria-expanded={open}
        aria-controls={mounted ? naming : undefined}
        onClick={(e) => (open ? close(true) : start(e.detail === 0))}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            if (!open) start(true);
            else
              menu.current
                ?.querySelector<HTMLElement>('button:not(:disabled),input:not(:disabled)')
                ?.focus({ preventScroll: true });
          }
        }}
      >
        {trigger}
      </button>
      {mounted &&
        createPortal(
          <div
            id={naming}
            className={
              'dropdown no-drag dropdown-surface' +
              (phase === 'closing' ? ' dropdown-closing' : '') +
              (!positioned ? ' dropdown-unpositioned' : '')
            }
            ref={menu}
            role="region"
            aria-label={label}
            aria-hidden={!open}
          >
            {children(() => close(true))}
          </div>,
          document.body,
        )}
    </>
  );
}
