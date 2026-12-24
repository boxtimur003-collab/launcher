import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import {StyleFx} from './StyleFx';
import {useChatBackground,useChatFast,useFxSpeed,useChatFxSurface,useCurrentFxStyle,useEffectsMotionAllowed} from '../bubblePreference';
import {useDecorationKind} from './DecorationSettings';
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
  /** Долистали до верха: показать более ранние сообщения. */
  onTop?: () => void;
  children: ReactNode;
}): JSX.Element {
  useChatFxSurface();
  const style=useCurrentFxStyle(), [wall]=useChatBackground(style),[fast]=useChatFast(style),[speed]=useFxSpeed(style);
  const base=useDecorationKind(style),motion=useEffectsMotionAllowed();
  const box = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  const [away, setAway] = useState(false);
  const prevH = useRef(0);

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
  // после подгрузки сверху остаёмся на том же сообщении
  useLayoutEffect(() => {
    const el = box.current;
    if (el && prevH.current && el.scrollHeight > prevH.current) {
      el.scrollTop += el.scrollHeight - prevH.current;
      prevH.current = 0;
    }
  });
  useEffect(() => {
    const watch = new ResizeObserver(() => stick.current && down());
    if (box.current) watch.observe(box.current);
    if (inner.current) watch.observe(inner.current);
    return () => watch.disconnect();
  }, []);

  return (
    <div className="chat-wrap" data-chat-wall={wall}>
      {motion&&(base||wall==='bubbles')&&<StyleFx kind={base} bubbles={wall==='bubbles'} fast={fast} speed={speed} scoped/>}
      <div
        className={props.className}
        ref={box}
        onScroll={(e) => {
          const el = e.currentTarget;
          const gap = el.scrollHeight - el.scrollTop - el.clientHeight;
          stick.current = gap < 40;
          if (el.scrollTop < 80 && props.onTop) {
            prevH.current = el.scrollHeight;
            props.onTop();
          }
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
