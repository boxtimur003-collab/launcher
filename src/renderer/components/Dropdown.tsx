import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

/**
 * Выпадающее меню поверх всего окна: рисуется в body, поэтому его не обрезают
 * карточки с overflow: hidden. Открывается вниз или вверх — где есть место.
 */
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
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const b = button.current?.getBoundingClientRect();
    const m = menu.current;
    if (!open || !b || !m) return;
    const below = window.innerHeight - b.bottom - 16;
    const above = b.top - 16;
    const up = below < Math.min(m.scrollHeight, 260) && above > below;
    m.style.maxHeight = `${Math.min(360, up ? above : below)}px`;
    m.style.left = `${Math.max(8, Math.min(b.left, window.innerWidth - m.offsetWidth - 8))}px`;
    m.style.top = up ? '' : `${b.bottom + 6}px`;
    m.style.bottom = up ? `${window.innerHeight - b.top + 6}px` : '';
  });

  useEffect(() => {
    if (!open) return;
    const outside = (e: MouseEvent): void => {
      const t = e.target as Node;
      if (!menu.current?.contains(t) && !button.current?.contains(t)) setOpen(false);
    };
    const key = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') setOpen(false);
    };
    const resize = (): void => setOpen(false);
    document.addEventListener('mousedown', outside);
    document.addEventListener('keydown', key);
    window.addEventListener('resize', resize);
    return () => {
      document.removeEventListener('mousedown', outside);
      document.removeEventListener('keydown', key);
      window.removeEventListener('resize', resize);
    };
  }, [open]);

  return (
    <>
      <button
        ref={button}
        className={className}
        aria-label={label}
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        {trigger}
      </button>
      {open &&
        createPortal(
          <div className="dropdown no-drag" ref={menu}>
            {children(() => setOpen(false))}
          </div>,
          document.body,
        )}
    </>
  );
}
