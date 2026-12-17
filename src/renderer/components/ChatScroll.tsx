import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';

/**
 * Лента переписки как в Telegram: пока читаете самый низ, она держится за низ
 * (новые сообщения, загрузка фото, клавиатура, растущее поле ввода).
 */
export function ChatScroll(props: {
  className: string;
  /** Меняется при переходе в другой чат. */
  chatKey: string;
  /** id последнего сообщения и моё ли оно. */
  newest?: string;
  mine: boolean;
  children: ReactNode;
}): JSX.Element {
  const box = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  const [away, setAway] = useState(false);

  const down = (): void => {
    const el = box.current;
    if (el) el.scrollTop = el.scrollHeight;
  };
  useLayoutEffect(() => {
    stick.current = true;
    down();
  }, [props.chatKey]);
  // своё сообщение всегда показываем, чужое — только если не листаете историю
  useLayoutEffect(() => {
    if (props.mine) stick.current = true;
    if (stick.current) down();
  }, [props.newest, props.mine]);
  useEffect(() => {
    const watch = new ResizeObserver(() => stick.current && down());
    if (box.current) watch.observe(box.current);
    if (inner.current) watch.observe(inner.current);
    return () => watch.disconnect();
  }, []);

  return (
    <div className="chat-wrap">
      <div
        className={props.className}
        ref={box}
        onScroll={(e) => {
          const el = e.currentTarget;
          const gap = el.scrollHeight - el.scrollTop - el.clientHeight;
          stick.current = gap < 40;
          setAway(gap > 200);
        }}
      >
        <div className="chat-inner" ref={inner}>
          {props.children}
        </div>
      </div>
      {away && (
        <button
          className="chat-down"
          aria-label="В конец переписки"
          onClick={() => box.current?.scrollTo({ top: box.current.scrollHeight, behavior: 'smooth' })}
        >
          <ChevronDown size={22} />
        </button>
      )}
    </div>
  );
}
