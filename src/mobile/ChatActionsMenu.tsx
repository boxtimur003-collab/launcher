import { useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Clapperboard, UserPlus, UsersRound } from 'lucide-react';
import './chat-actions-menu.css';

export type ChatAction = 'friend' | 'group' | 'cinema';

export function chatActionItems(canWatch: boolean): ChatAction[] {
  return canWatch ? ['friend', 'group', 'cinema'] : ['friend', 'group'];
}

const ACTIONS = {
  friend: { title: 'Добавить друга', Icon: UserPlus },
  group: { title: 'Новая группа', Icon: UsersRound },
  cinema: { title: 'Войти в кинозал', Icon: Clapperboard },
};

interface Position {
  top: number;
  left: number;
  width: number;
  maxHeight: number;
}

/** Anchored, opaque menu. The cinema action is supplied only by the existing access check. */
export function ChatActionsMenu({ anchor, canWatch, onAction, onClose }: {
  anchor: HTMLButtonElement;
  canWatch: boolean;
  onAction(action: ChatAction): void;
  onClose(): void;
}): JSX.Element {
  const panel = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const restore = useRef(true);
  const actions = chatActionItems(canWatch);
  const [position, setPosition] = useState<Position | null>(null);

  useLayoutEffect(() => {
    const place = (): void => {
      const viewport = window.visualViewport;
      const left = viewport?.offsetLeft ?? 0;
      const top = viewport?.offsetTop ?? 0;
      const width = viewport?.width ?? window.innerWidth;
      const height = viewport?.height ?? window.innerHeight;
      const margin = 10;
      const menuWidth = Math.max(0, Math.min(244, width - margin * 2));
      const estimatedHeight = actions.length * 49 + 12;
      const rect = anchor.getBoundingClientRect();
      const bottom = top + height - margin;
      const below = rect.bottom + 7;
      const above = rect.top - estimatedHeight - 7;
      const y = below + estimatedHeight <= bottom || above < top + margin
        ? Math.max(top + margin, Math.min(below, bottom - Math.min(estimatedHeight, height - margin * 2)))
        : above;
      setPosition({
        top: y,
        left: Math.max(left + margin, Math.min(rect.right - menuWidth, left + width - menuWidth - margin)),
        width: menuWidth,
        maxHeight: Math.max(0, bottom - y),
      });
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
  }, [anchor, actions.length]);

  useLayoutEffect(() => {
    const first = requestAnimationFrame(() => panel.current?.querySelector<HTMLButtonElement>('button')?.focus({ preventScroll: true }));
    const back = (event: Event): void => {
      if (event.defaultPrevented) return;
      event.preventDefault();
      closeRef.current();
    };
    const key = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') { event.preventDefault(); closeRef.current(); return; }
      if (!['ArrowDown', 'ArrowUp', 'Home', 'End', 'Tab'].includes(event.key)) return;
      const items = Array.from(panel.current?.querySelectorAll<HTMLButtonElement>('button') ?? []);
      if (!items.length) return;
      event.preventDefault();
      const index = items.findIndex(item => item === document.activeElement);
      const next = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1
        : event.key === 'ArrowUp' || (event.key === 'Tab' && event.shiftKey)
          ? (index <= 0 ? items.length - 1 : index - 1) : (index + 1) % items.length;
      items[next]?.focus({ preventScroll: true });
    };
    window.addEventListener('timor-back', back);
    window.addEventListener('keydown', key);
    return () => {
      cancelAnimationFrame(first);
      window.removeEventListener('timor-back', back);
      window.removeEventListener('keydown', key);
      if (restore.current && anchor.isConnected) anchor.focus({ preventScroll: true });
    };
  }, [anchor]);

  return createPortal(
    <div className="chat-actions-backdrop" onClick={onClose}>
      <div
        id="chat-actions-menu"
        className="chat-actions-panel"
        role="menu"
        aria-label="Действия с чатами"
        ref={panel}
        style={position ?? { visibility: 'hidden' }}
        onClick={event => event.stopPropagation()}
      >
        {actions.map(action => {
          const { Icon, title } = ACTIONS[action];
          return <button type="button" role="menuitem" className="chat-actions-item" key={action}
            onClick={() => { restore.current = false; onAction(action); }}>
            <Icon size={20} aria-hidden="true" />
            <span>{title}</span>
          </button>;
        })}
      </div>
    </div>,
    document.body,
  );
}
