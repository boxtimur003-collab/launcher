import { useEffect, useState } from 'react';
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
import { OwnerName } from './OwnerName';
import { ChatScroll } from './ChatScroll';
import { ChatInput, MessageRow, dayLabel } from './chatBits';
import { previewText } from './media';
import { ImportBuildDialog } from './BuildShareDialog';
import type { BuildManifest } from '../../shared/buildManifest';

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
  const [importBuild, setImportBuild] = useState<BuildManifest | null>(null);
  const [card, setCard] = useState(false);
  const [shown, setShown] = useState(40);
  const [compose, setCompose] = useState<{ kind: 'reply' | 'edit'; msg: ChatMessage } | null>(null);
  const [fill, setFill] = useState({ text: '', n: 0 });
  useEffect(() => {
    setShown(40);
    setCompose(null);
  }, [friend.id]);
  const visible = S.messages.slice(-shown);
  const p = S.presence[friend.otherUid];
  const about = useProfile(friend.otherUid).about;

  // новый чат — вниз; новое сообщение — вниз, только если читали самый низ
  const last = S.messages[S.messages.length - 1];

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') S.setActiveChat(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [S]);

  const send = async (value: string): Promise<void> => {
    const c = compose;
    try {
      if (c?.kind === 'edit') {
        setCompose(null);
        if (value.trim() !== c.msg.text) await S.editMessage(friend, c.msg.id, value);
        return;
      }
      setCompose(null);
      const quote = c
        ? {
            id: c.msg.id,
            name: c.msg.from === friend.otherUid ? friend.name : 'Вы',
            text: previewText(c.msg.text).slice(0, 200),
          }
        : undefined;
      await S.send(friend, value, quote);
    } catch (e) {
      L.toast('error', socialError(e));
      throw e;
    }
  };

  const jump = (id: string): void => {
    const el = document.getElementById(`m-${id}`);
    if (!el) return;
    el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    el.classList.add('flash');
    window.setTimeout(() => el.classList.remove('flash'), 1200);
  };

  const remove = (m: ChatMessage): void => {
    S.deleteMessage(friend, m.id).catch((e) => L.toast('error', socialError(e)));
  };

  let prevDay = '';
  let prevFrom = '';
  return (
    <section className="chat card tg-chat-panel" aria-label={`Чат с ${friend.name}`}>
      <header className="chat-head tg-chat-head">
        <button type="button" className="grow" aria-label="Открыть профиль друга" onClick={() => setCard(true)}
          style={{ display: 'flex', alignItems: 'center', textAlign: 'left', gap: 10, padding: 0, border: 0, background: 'transparent', color: 'inherit', minWidth: 0 }}>
          <Avatar uid={friend.otherUid} name={friend.name} size={42} online={Boolean(p)} />
          <div className="grow chat-title">
            <OwnerName uid={friend.otherUid} name={friend.name} />
            <small className={S.peerTyping ? 'chat-typing-status' : p ? 'tg-status on' : 'muted'} aria-live="polite">
              {S.peerTyping ? 'печатает…' : p ? (p.state === 'playing' ? describePlaying(p) : 'в сети') : 'не в сети'}
              {about && !S.peerTyping ? ` · ${about}` : ''}
            </small>
          </div>
        </button>
        {p && joinTarget(p) && (
          <button className="btn primary tg-join" onClick={() => setJoining(true)}>
            <Users size={15} /> Присоединиться
          </button>
        )}
        <button
          className="icon-btn call-start"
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
      {importBuild && <ImportBuildDialog build={importBuild} close={() => setImportBuild(null)} />}
      {joining && p && <JoinModal friend={friend} presence={p} onClose={() => setJoining(false)} />}

      <ChatScroll
        className="chat-list"
        chatKey={friend.id}
        newest={last?.id}
        mine={last !== undefined && last.from !== friend.otherUid}
        onTop={S.messages.length > shown ? () => setShown((n) => n + 40) : undefined}
      >
        {S.messagesLoading && (
          <div className="chat-skel">
            {[70, 45, 80, 55, 65].map((w, i) => (
              <i key={i} className={i % 2 ? 'mine' : ''} style={{ width: `${w}%` }} />
            ))}
          </div>
        )}
        {!S.messagesLoading && S.messages.length === 0 && (
          <p className="muted chat-empty">Сообщений пока нет. Напишите первым.</p>
        )}
        {visible.map((m) => {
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
              build={m.build}
              onOpenBuild={setImportBuild}
              at={m.at}
              pending={m.pending}
              head={head}
              day={newDay ? day : undefined}
              onDelete={mine ? () => remove(m) : undefined}
              id={m.id}
              peerRead={S.peerRead}
              me={S.uid ?? undefined}
              reply={m.reply}
              edited={m.edited}
              reactions={m.reactions}
              onReply={() => setCompose({ kind: 'reply', msg: m })}
              onEdit={
                mine
                  ? () => {
                      setCompose({ kind: 'edit', msg: m });
                      setFill((f) => ({ text: m.text, n: f.n + 1 }));
                    }
                  : undefined
              }
              onReact={(e) => void S.react(friend, m, e).catch((err) => L.toast('error', socialError(err)))}
              onJump={jump}
            />
          );
        })}
      </ChatScroll>

      <ChatInput
        key={friend.id}
        placeholder="Написать сообщение…"
        autoFocus
        onSend={send}
        draftKey={friend.id}
        onTyping={S.typing}
        prefill={fill}
        banner={
          compose
            ? {
                kind: compose.kind,
                title:
                  compose.kind === 'edit'
                    ? 'Изменить сообщение'
                    : `Ответ: ${compose.msg.from === friend.otherUid ? friend.name : 'Вы'}`,
                text: previewText(compose.msg.text),
              }
            : undefined
        }
        onCancelBanner={() => {
          if (compose?.kind === 'edit') setFill((f) => ({ text: '', n: f.n + 1 }));
          setCompose(null);
        }}
      />
    </section>
  );
}
