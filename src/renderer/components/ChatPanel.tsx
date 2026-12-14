import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { useLauncher } from '../store';
import { useSocial } from '../social/SocialProvider';
import { useProfile } from '../social/profiles';
import { socialError } from '../social/errors';
import type { ChatMessage, Friendship } from '../social/model';
import { Avatar } from './Avatar';
import { ChatInput, MessageRow, dayLabel } from './chatBits';

export function ChatPanel({ friend }: { friend: Friendship }): JSX.Element {
  const L = useLauncher();
  const S = useSocial();
  const [busy, setBusy] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  const p = S.presence[friend.otherUid];
  const about = useProfile(friend.otherUid).about;

  // новый чат — вниз; новое сообщение — вниз, только если читали самый низ
  useLayoutEffect(() => {
    stick.current = true;
  }, [friend.id]);
  useLayoutEffect(() => {
    const el = listRef.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  }, [S.messages, friend.id]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') S.setActiveChat(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [S]);

  const send = async (value: string): Promise<void> => {
    setBusy(true);
    stick.current = true;
    try {
      await S.send(friend, value);
    } catch (e) {
      L.toast('error', socialError(e));
      throw e;
    } finally {
      setBusy(false);
    }
  };

  const remove = (m: ChatMessage): void => {
    S.deleteMessage(friend, m.id).catch((e) => L.toast('error', socialError(e)));
  };

  let prevDay = '';
  let prevFrom = '';
  return (
    <section className="chat card" aria-label={`Чат с ${friend.name}`}>
      <header className="chat-head">
        <Avatar uid={friend.otherUid} name={friend.name} size={40} online={Boolean(p)} />
        <div className="grow chat-title">
          <b>{friend.name}</b>
          <small className="muted">
            {p ? (p.state === 'playing' ? `Играет: ${p.game}` : 'В сети') : 'Не в сети'}
            {about ? ` · ${about}` : ''}
          </small>
        </div>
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
          const newDay = day !== prevDay;
          prevDay = day;
          const head = newDay || prevFrom !== m.from;
          prevFrom = m.from;
          const mine = m.from !== friend.otherUid;
          return (
            <MessageRow
              key={m.id}
              mine={mine}
              uid={m.from}
              name={friend.name}
              text={m.text}
              at={m.at}
              pending={m.pending}
              head={head}
              day={newDay ? day : undefined}
              onDelete={() => remove(m)}
            />
          );
        })}
      </div>

      <ChatInput placeholder="Написать сообщение…" busy={busy} autoFocus onSend={send} />
    </section>
  );
}
