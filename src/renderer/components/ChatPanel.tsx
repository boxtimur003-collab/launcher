import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { Send, Trash2, X } from 'lucide-react';
import { useLauncher } from '../store';
import { useSocial } from '../social/SocialProvider';
import { socialError } from '../social/errors';
import { MAX_MESSAGE, type ChatMessage, type Friendship } from '../social/model';

const time = (ms: number): string =>
  new Date(ms).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });

function dayLabel(ms: number): string {
  const d = new Date(ms);
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  if (d.toDateString() === today.toDateString()) return 'Сегодня';
  if (d.toDateString() === yesterday.toDateString()) return 'Вчера';
  return d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' });
}

export function ChatPanel({ friend }: { friend: Friendship }): JSX.Element {
  const L = useLauncher();
  const S = useSocial();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  const p = S.presence[friend.otherUid];

  // новый чат — вниз; новое сообщение — вниз, только если читали самый низ
  useLayoutEffect(() => {
    stick.current = true;
  }, [friend.id]);
  useLayoutEffect(() => {
    const el = listRef.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  }, [S.messages, friend.id]);

  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent): void => {
      if (e.key === 'Escape') S.setActiveChat(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [S]);

  const submit = async (): Promise<void> => {
    const value = text;
    if (!value.trim() || busy) return;
    setBusy(true);
    stick.current = true;
    try {
      await S.send(friend, value);
      setText('');
    } catch (e) {
      L.toast('error', socialError(e));
    }
    setBusy(false);
  };

  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>): void => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      void submit();
    }
  };

  const remove = (m: ChatMessage): void => {
    S.deleteMessage(friend, m.id).catch((e) => L.toast('error', socialError(e)));
  };

  let prevDay = '';
  return (
    <section className="chat card" aria-label={`Чат с ${friend.name}`}>
      <header className="chat-head">
        <span className={`dot${p ? ' on' : ''}`} />
        <b className="grow">{friend.name}</b>
        <small className="muted">
          {p ? (p.state === 'playing' ? `Играет: ${p.game}` : 'В сети') : 'Не в сети'}
        </small>
        <button className="icon-btn" title="Закрыть чат" onClick={() => S.setActiveChat(null)}>
          <X size={16} />
        </button>
      </header>

      <div
        className="chat-list"
        ref={listRef}
        onScroll={(e) => {
          const el = e.currentTarget;
          stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
        }}
      >
        {S.messages.length === 0 && (
          <p className="muted chat-empty">Сообщений пока нет. Напишите первым.</p>
        )}
        {S.messages.map((m) => {
          const day = dayLabel(m.at);
          const sep = day !== prevDay;
          prevDay = day;
          const mine = m.from !== friend.otherUid;
          return (
            <div key={m.id} className="chat-row">
              {sep && <div className="chat-day">{day}</div>}
              <div className={`bubble${mine ? ' mine' : ''}${m.pending ? ' pending' : ''}`}>
                <span className="bubble-text">{m.text}</span>
                <small className="bubble-meta">
                  {time(m.at)}
                  {mine && !m.pending && (
                    <button
                      className="bubble-del"
                      title="Удалить сообщение"
                      onClick={() => remove(m)}
                    >
                      <Trash2 size={12} />
                    </button>
                  )}
                </small>
              </div>
            </div>
          );
        })}
      </div>

      <div className="chat-input">
        <textarea
          rows={1}
          placeholder="Сообщение… Enter — отправить, Shift+Enter — новая строка"
          maxLength={MAX_MESSAGE}
          value={text}
          autoFocus
          onChange={(e) => setText(e.target.value)}
          onKeyDown={onKey}
        />
        <button
          className="btn primary"
          disabled={busy || !text.trim()}
          onClick={() => void submit()}
          title="Отправить"
        >
          <Send size={16} />
        </button>
      </div>
    </section>
  );
}
