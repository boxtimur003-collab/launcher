import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { MoreVertical, Phone, Trash2, Users } from 'lucide-react';
import { useLauncher } from '../store';
import { useSocial } from '../social/SocialProvider';
import { useVoice } from '../social/VoiceProvider';
import { describePlaying, joinTarget } from '../../shared/activity';
import { Dropdown } from './Dropdown';
import { JoinModal } from './JoinModal';
import { FriendProfile } from './FriendProfile';
import { useProfile } from '../social/profiles';
import { socialError } from '../social/errors';
import type { ChatMessage, Friendship } from '../social/model';
import { Avatar } from './Avatar';
import { ChatInput, MessageRow, dayLabel } from './chatBits';

function FriendMenu(props: { friend: Friendship; close: () => void }): JSX.Element {
  const S = useSocial();
  const L = useLauncher();
  const [sure, setSure] = useState(false);
  return (
    <button
      className="tg-menu-item danger"
      onClick={() => {
        if (!sure) {
          setSure(true);
          return;
        }
        props.close();
        S.remove(props.friend).catch((e) => L.toast('error', socialError(e)));
      }}
    >
      <Trash2 size={15} /> {sure ? 'Точно удалить из друзей?' : 'Удалить из друзей'}
    </button>
  );
}

export function ChatPanel({ friend }: { friend: Friendship }): JSX.Element {
  const L = useLauncher();
  const S = useSocial();
  const V = useVoice();
  const [joining, setJoining] = useState(false);
  const [card, setCard] = useState(false);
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
    stick.current = true;
    try {
      await S.send(friend, value);
    } catch (e) {
      L.toast('error', socialError(e));
      throw e;
    }
  };

  const remove = (m: ChatMessage): void => {
    S.deleteMessage(friend, m.id).catch((e) => L.toast('error', socialError(e)));
  };

  let prevDay = '';
  let prevFrom = '';
  return (
    <section className="chat card tg-chat-panel" aria-label={`Чат с ${friend.name}`}>
      <header className="chat-head tg-chat-head">
        <Avatar uid={friend.otherUid} name={friend.name} size={42} online={Boolean(p)} />
        <div className="grow chat-title">
          <b>{friend.name}</b>
          <small className={p ? 'tg-status on' : 'muted'}>
            {p ? (p.state === 'playing' ? describePlaying(p) : 'в сети') : 'не в сети'}
            {about ? ` · ${about}` : ''}
          </small>
        </div>
        <button className="btn" onClick={() => setCard(true)}>
          Профиль
        </button>
        {p && joinTarget(p) && (
          <button className="btn primary tg-join" onClick={() => setJoining(true)}>
            <Users size={15} /> Присоединиться
          </button>
        )}
        <button
          className="icon-btn"
          title={
            p ? 'Позвонить' : 'Позвонить: друг не в сети, звонок останется у него в пропущенных'
          }
          disabled={V.joining || Boolean(V.calling)}
          onClick={() => void V.call(friend)}
        >
          <Phone size={17} />
        </button>
        <Dropdown className="icon-btn" label="Меню чата" trigger={<MoreVertical size={17} />}>
          {(close) => <FriendMenu friend={friend} close={close} />}
        </Dropdown>
      </header>
      {card && (
        <FriendProfile
          friend={friend}
          presence={p}
          onClose={() => setCard(false)}
          onJoin={() => {
            setCard(false);
            setJoining(true);
          }}
        />
      )}
      {joining && p && <JoinModal friend={friend} presence={p} onClose={() => setJoining(false)} />}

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
              onDelete={mine ? () => remove(m) : undefined}
            />
          );
        })}
      </div>

      <ChatInput placeholder="Написать сообщение…" autoFocus onSend={send} />
    </section>
  );
}
