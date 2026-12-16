import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { Send, Smile, Trash2 } from 'lucide-react';
import { MAX_MESSAGE } from '../social/model';
import { nameColor } from '../social/avatars';
import { Avatar } from './Avatar';

export const time = (ms: number): string =>
  new Date(ms).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });

export function dayLabel(ms: number): string {
  const d = new Date(ms);
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  if (d.toDateString() === today.toDateString()) return 'Сегодня';
  if (d.toDateString() === yesterday.toDateString()) return 'Вчера';
  return d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' });
}

/** Сообщение: у чужих слева аватар и цветной ник (только у первого в серии), свои справа акцентным цветом. */
export function MessageRow(props: {
  mine: boolean;
  uid: string;
  name: string;
  text: string;
  at: number;
  pending?: boolean;
  /** Показать аватар и ник (первое сообщение серии). */
  head: boolean;
  day?: string;
  onDelete?: () => void;
}): JSX.Element {
  return (
    <div className="chat-row">
      {props.day && <div className="chat-day">{props.day}</div>}
      <div className={`msg${props.mine ? ' mine' : ''}`}>
        {!props.mine && (
          <span className="msg-av">
            {props.head && <Avatar uid={props.uid} name={props.name} size={36} />}
          </span>
        )}
        <div className="msg-col">
          {!props.mine && props.head && (
            <small className="msg-author" style={{ color: nameColor(props.uid) }}>
              {props.name}
            </small>
          )}
          <div className={`bubble${props.mine ? ' mine' : ''}${props.pending ? ' pending' : ''}`}>
            <span className="bubble-text">{props.text}</span>
            <small className="bubble-meta">
              {props.at ? time(props.at) : ''}
              {!props.pending && props.onDelete && (
                <button className="bubble-del" title="Удалить сообщение" onClick={props.onDelete}>
                  <Trash2 size={12} />
                </button>
              )}
            </small>
          </div>
        </div>
      </div>
    </div>
  );
}

/** Полный набор эмодзи с поиском и категориями (emoji-mart), данные лежат внутри лаунчера. */
function EmojiPicker(props: { onPick: (e: string) => void; onClose: () => void }): JSX.Element {
  const box = useRef<HTMLDivElement>(null);
  const cb = useRef(props);
  cb.current = props;
  useEffect(() => {
    let dead = false;
    let node: HTMLElement | null = null;
    void Promise.all([
      import('emoji-mart'),
      import('@emoji-mart/data'),
      import('@emoji-mart/data/i18n/ru.json'),
    ]).then(([mart, data, ru]) => {
      if (dead || !box.current) return;
      node = new mart.Picker({
        data: data.default,
        i18n: ru.default,
        set: 'native',
        previewPosition: 'none',
        onEmojiSelect: (e: { native: string }) => cb.current.onPick(e.native),
      }) as unknown as HTMLElement;
      box.current.appendChild(node);
    });
    const key = (e: globalThis.KeyboardEvent): void => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      cb.current.onClose();
    };
    window.addEventListener('keydown', key, true);
    return () => {
      dead = true;
      node?.remove();
      window.removeEventListener('keydown', key, true);
    };
  }, []);
  return <div className="emoji-pop" ref={box} />;
}

/** Поле ввода с кнопкой смайликов и отправкой по Enter (Shift+Enter — новая строка). */
export function ChatInput(props: {
  placeholder: string;
  busy: boolean;
  autoFocus?: boolean;
  onSend: (text: string) => Promise<void>;
  extra?: ReactNode;
}): JSX.Element {
  const [text, setText] = useState('');
  const [emoji, setEmoji] = useState(false);
  const area = useRef<HTMLTextAreaElement>(null);

  const submit = async (): Promise<void> => {
    if (!text.trim() || props.busy) return;
    try {
      await props.onSend(text);
      setText('');
    } catch {
      /* ошибку показывает вызывающий, текст остаётся в поле */
    }
  };
  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>): void => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      void submit();
    }
  };
  const add = (em: string): void => {
    setText((t) => (t + em).slice(0, MAX_MESSAGE));
    setEmoji(false);
    area.current?.focus();
  };

  return (
    <div className="chat-input">
      {emoji && <EmojiPicker onPick={add} onClose={() => setEmoji(false)} />}
      <div className="chat-field">
        <textarea
          ref={area}
          rows={1}
          placeholder={props.placeholder}
          maxLength={MAX_MESSAGE}
          value={text}
          autoFocus={props.autoFocus}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={onKey}
        />
        <button
          type="button"
          className="icon-btn"
          title="Смайлики"
          onClick={() => setEmoji((v) => !v)}
        >
          <Smile size={18} />
        </button>
      </div>
      {props.extra}
      <button
        className="send-btn"
        disabled={props.busy || !text.trim()}
        onClick={() => void submit()}
        title="Отправить"
      >
        <Send size={18} />
      </button>
    </div>
  );
}
