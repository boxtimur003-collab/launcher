import { ServicePreview } from '../renderer/components/ServicePreview';
import { Cinema, useCinemaAccess } from '../renderer/components/Cinema';
import { Component, lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react';
import type { ChatMessage } from '../renderer/social/model';
import { DeviceDiagnostics } from '../renderer/components/DeviceDiagnostics';
import { activityLabel, activityOnline, useActivityClock } from '../renderer/social/activityClock';
import { useSocial } from '../renderer/social/SocialProvider';
import { useGroups } from '../renderer/social/GroupsProvider';
import { useVoice } from '../renderer/social/VoiceProvider';
import { socialError } from '../renderer/social/errors';
import { onToast } from './store';
import { ChatActionsMenu, type ChatAction } from './ChatActionsMenu';
import { Avatar, GroupTile } from '../renderer/components/Avatar';
import { CallScreen, IncomingScreen } from './CallScreen';
import { ChatScroll } from '../renderer/components/ChatScroll';
import { ChatInput, MessageRow, dayLabel, time } from '../renderer/components/chatBits';
import { previewText } from '../renderer/components/media';
import { UpdateBar } from './update';
import { PermissionOnboarding, rememberPermissionExplanation, shouldExplainPermissions } from './PermissionChecklist';
import { LoginProgress, Pickaxe, Splash } from './Splash';
import { people } from './clock';
import { googleLogin, useNative } from './native';
import { useAnimatedMobileMessages } from './animatedMessages';
import {
  ArrowLeft,
  Hash,
  MessageCircle,
  Phone,
  Plus,
  Search,
  Settings,
  UserPlus,
  Users,
  Volume2,
} from 'lucide-react';

/** Выполняет действие и показывает ошибку, если оно не удалось. */
let showToast: (t: string) => void = () => undefined;
const run = (p: Promise<unknown>): void => void p.catch((e) => showToast(socialError(e)));

/** Одна строка ввода с кнопкой. */
function Line({
  hint,
  button,
  onSend,
  autoFocus = false,
}: {
  hint: string;
  button: string;
  onSend(text: string): Promise<unknown>;
  autoFocus?: boolean;
}): JSX.Element {
  const [text, setText] = useState('');
  const submit = (): void => {
    const t = text.trim();
    if (!t) return;
    setText('');
    void onSend(t).catch((e) => {
      setText(t);
      showToast(socialError(e));
    });
  };
  return (
    <div className="line">
      <input
        value={text}
        autoFocus={autoFocus}
        placeholder={hint}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => e.key === 'Enter' && submit()}
      />
      <button onClick={submit}>{button}</button>
    </div>
  );
}

function Login(): JSX.Element {
  const S = useSocial();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [nickname,setNickname]=useState('');
  const [pending, setPending] = useState(false);
  const inFlight=useRef(false);
  const [creating, setCreating] = useState(false);
  const validEmail = (): boolean => /^\S+@\S+\.\S+$/.test(email.trim());
  const signIn = async (action: () => Promise<unknown>): Promise<void> => {
    if (pending || inFlight.current) return;
    inFlight.current=true;
    setPending(true);
    try { await action(); } catch (error) { showToast(socialError(error)); }
    finally { inFlight.current=false;setPending(false); }
  };
  /** Проверяем поля до запроса, чтобы сказать, что именно не заполнено. */
  const withFields = (action: () => Promise<unknown>): void => {
    if(inFlight.current)return;
    if (!validEmail())
      showToast('Впишите почту целиком, например name@gmail.com.');
    else if (password.length < 6) showToast('Пароль должен быть не короче 6 символов.');
    else void signIn(action);
  };
  // Splash handles the initial session restoration.
  if (S.status === 'loading') return <div className="login login-loading"><LoginProgress /></div>;
  return (
    <div className="login">
      <section className="mobile-login-card" aria-labelledby="mobile-login-title" aria-busy={pending}>
      {pending ? <LoginProgress label="Входим в аккаунт…" /> : <Pickaxe size={72} />}
      <h1 id="mobile-login-title">Тимор лаунчер</h1>
      {S.status === 'profileError' && <>
        <p>Ваш вход сохранён. Не удалось получить профиль.</p>
        {S.error && <small role="alert">{S.error}</small>}
        <button className="primary" onClick={S.retryProfile}>Повторить</button>
        <button onClick={() => void S.logout()}>Выйти из аккаунта</button>
      </>}
      {S.status === 'needName' && (
        <form className="line mobile-login-name" noValidate onSubmit={event=>{
          event.preventDefault();const name=nickname.trim();if(name)void signIn(()=>S.chooseName(name));
        }}>
          <input aria-label="Придумайте ник" placeholder="Придумайте ник" value={nickname} disabled={pending} onChange={event=>setNickname(event.target.value)} />
          <button type="submit" disabled={pending||!nickname.trim()}>Готово</button>
        </form>
      )}
      {S.status === 'signedOut' && (
        <>
          <p className="mobile-login-note">Чаты, звонки и друзья в одном аккаунте.</p>
          <button type="button" className="primary mobile-login-google" disabled={pending} onClick={() => void signIn(googleLogin)}>
            Войти через Google
          </button>
          <div className="mobile-login-divider" aria-hidden="true">или по почте</div>
          <form className="mobile-login-form" noValidate onSubmit={event => {
            event.preventDefault();
            withFields(() => creating ? S.register(email.trim(), password) : S.login(email.trim(), password));
          }}>
            <label className="mobile-login-field">
              <span>Почта</span>
              <input type="email" name="email" autoComplete="email" inputMode="email" autoCapitalize="none" spellCheck={false}
                placeholder="name@example.com" value={email} disabled={pending} onChange={(e) => setEmail(e.target.value)} />
            </label>
            <label className="mobile-login-field">
              <span>Пароль</span>
              <input type="password" name="password" autoComplete={creating ? 'new-password' : 'current-password'}
                placeholder="Введите пароль" value={password} disabled={pending} onChange={(e) => setPassword(e.target.value)} />
            </label>
            <button type="submit" className="primary" disabled={pending}>{creating ? 'Зарегистрироваться' : 'Войти'}</button>
          </form>
          <div className="mobile-login-actions">
            <button type="button" disabled={pending} onClick={() => {if(!inFlight.current)setCreating(value => !value);}}>
              {creating ? 'Уже есть аккаунт' : 'Создать аккаунт'}
            </button>
            {!creating && <button type="button" disabled={pending} onClick={() => {
              if (!validEmail()) { showToast('Сначала введите почту.'); return; }
              void signIn(async () => { await S.resetPassword(email.trim()); showToast('Письмо отправлено на почту.'); });
            }}>Забыли пароль?</button>}
          </div>
        </>
      )}
      </section>
    </div>
  );
}

function Screen({
  title,
  back,
  action,
  lead,
  sub,
  children,
}: {
  lead?: ReactNode;
  sub?: ReactNode;
  title: string;
  back(): void;
  action?: ReactNode;
  children: ReactNode;
}): JSX.Element {
  const el = useRef<HTMLDivElement>(null);
  const start = useRef<{ x: number; y: number; dx: number } | null>(null);
  const move = (x: number, animate: boolean): void => {
    if (!el.current) return;
    el.current.style.transition = animate ? 'transform .2s ease-out' : 'none';
    el.current.style.transform = x ? `translateX(${x}px)` : '';
  };
  const close = (): void => {
    move(window.innerWidth, true);
    window.setTimeout(back, 200);
  };
  useEffect(() => {
    const onBack = (e: Event): void => {
      e.preventDefault();
      close();
    };
    window.addEventListener('timor-back', onBack);
    return () => window.removeEventListener('timor-back', onBack);
  });
  return (
    <div
      ref={el}
      className="screen"
      onTouchStart={(e) => {
        const t = e.touches[0]!;
        const busy = (e.target as Element).closest('audio,video,input,.composer');
        start.current = busy ? null : { x: t.clientX, y: t.clientY, dx: 0 };
      }}
      onTouchMove={(e) => {
        const s = start.current;
        if (!s) return;
        const t = e.touches[0]!;
        const dx = t.clientX - s.x;
        // вертикальная прокрутка важнее жеста
        if (!s.dx && Math.abs(t.clientY - s.y) > Math.max(10, dx)) start.current = null;
        else if (dx > 10) move((s.dx = dx), false);
      }}
      onTouchEnd={() => {
        if ((start.current?.dx ?? 0) > 90) close();
        else move(0, true);
        start.current = null;
      }}
      onTouchCancel={() => move(0, true)}
    >
      <header>
        <button className="icon" aria-label="Назад" onClick={close}>
          <ArrowLeft />
        </button>
        {lead}
        <div className="head">
          <h2>{title}</h2>
          {sub && <small>{sub}</small>}
        </div>
        {action}
      </header>
      {children}
    </div>
  );
}

function Messages({
  chat,
  list,
  name,
  dm,
}: {
  chat: string;
  list: {
    id: string;
    from: string;
    text: string;
    at: number;
    pending?: boolean;
    reply?: { id: string; name: string; text: string };
    edited?: boolean;
    reactions?: Record<string, string>;
    build?: ChatMessage['build'];
  }[];
  name(uid: string): string;
  /** Личный чат: ответы, правка, реакции и удаление. */
  dm?: {
    onReply(m: ChatMessage): void;
    onEdit(m: ChatMessage): void;
    onReact(m: ChatMessage, emoji: string): void;
    onDelete(m: ChatMessage): void;
    /** Только личные чаты. */
    peerRead?: number;
  };
}): JSX.Element {
  const S = useSocial();
  // сразу рисуем только последние сообщения, иначе открытие и выход тормозят
  const [count, setCount] = useState(40);
  const { rows, ownNew, finish } = useAnimatedMobileMessages(chat, list, count);
  const last = list[list.length - 1];
  return (
    <ChatScroll className="scroll mobile-chat" chatKey={chat} newest={last?.id} mine={Boolean(last && last.from === S.uid && ownNew(last.id))}>
      {list.length > count && <button onClick={() => setCount(count + 40)}>Показать раньше</button>}
      {rows.map(({ message: m, exiting }, i) => {
        const prev = rows[i - 1]?.message;
        const day = !prev || dayLabel(prev.at) !== dayLabel(m.at) ? dayLabel(m.at) : undefined;
        return (
          <div
            key={m.id}
            className={`mobile-message-slot${exiting ? ' exiting' : ''}`}
            aria-hidden={exiting || undefined}
            onAnimationEnd={(e) => { if (exiting && e.target === e.currentTarget && e.animationName === 'mobile-message-collapse') finish(m.id); }}
          >
          <div className="mobile-message-body">
          <MessageRow
            mobile
            removing={exiting}
            mine={m.from === S.uid}
            uid={m.from}
            name={name(m.from)}
            text={m.text}
            build={m.build}
            at={m.at}
            pending={m.pending}
            day={day}
            head={Boolean(day) || prev?.from !== m.from}
            {...(dm
              ? {
                  id: m.id,
                  peerRead: dm.peerRead,
                  me: S.uid ?? undefined,
                  reply: m.reply,
                  edited: m.edited,
                  reactions: m.reactions,
                  onReply: () => dm.onReply(m as ChatMessage),
                  onEdit: m.from === S.uid ? () => dm.onEdit(m as ChatMessage) : undefined,
                  onDelete: m.from === S.uid ? () => dm.onDelete(m as ChatMessage) : undefined,
                  onReact: (e: string) => dm.onReact(m as ChatMessage, e),
                  onJump: (id: string) => {
                    const el = document.getElementById(`m-${id}`);
                    el?.scrollIntoView({ block: 'center', behavior: 'smooth' });
                    el?.classList.add('flash');
                    window.setTimeout(() => el?.classList.remove('flash'), 1200);
                  },
                }
              : {})}
          />
          </div>
          </div>
        );
      })}
    </ChatScroll>
  );
}

function GroupsTab({ gid, setGid }: { gid: string | null; setGid(id: string | null): void }): JSX.Element | null {
  const S = useSocial();
  const G = useGroups();
  const V = useVoice();
  const group = G.groups.find((g) => g.id === gid);
  const channel = group?.channels.find((c) => c.id === G.open?.cid && group.id === G.open.gid);
  const [gc, setGc] = useState<{ kind: 'reply' | 'edit'; msg: ChatMessage } | null>(null);
  const [gfill, setGfill] = useState({ text: '', n: 0 });
  useEffect(() => setGc(null), [channel?.id]);

  if (group && channel) {
    return (
      <Screen key={channel.id} title={`# ${channel.name}`} back={() => G.setOpen(null)}>
        <Messages
          chat={channel.id}
          list={G.chat}
          name={(u) => group.members.find((m) => m.uid === u)?.name ?? '?'}
          dm={{
            onReact: (m, e) => void G.react(group.id, channel.id, m, e).catch((err) => showToast(socialError(err))),
            onDelete: (m) => void G.deleteMessage(group.id, channel.id, m.id).catch((err) => showToast(socialError(err))),
            onReply: (m) => setGc({ kind: 'reply', msg: m }),
            onEdit: (m) => {
              setGc({ kind: 'edit', msg: m });
              setGfill((f) => ({ text: m.text, n: f.n + 1 }));
            },
          }}
        />
        <ChatInput
          key={channel.id}
          placeholder="Сообщение"
          draftKey={`g-${channel.id}`}
          prefill={gfill}
          banner={
            gc
              ? {
                  kind: gc.kind,
                  title:
                    gc.kind === 'edit'
                      ? 'Изменить сообщение'
                      : `Ответ: ${gc.msg.from === S.uid ? 'Вы' : (group.members.find((m) => m.uid === gc.msg.from)?.name ?? '?')}`,
                  text: previewText(gc.msg.text),
                }
              : undefined
          }
          onCancelBanner={() => {
            if (gc?.kind === 'edit') setGfill((f) => ({ text: '', n: f.n + 1 }));
            setGc(null);
          }}
          onSend={async (t) => {
            const c = gc;
            setGc(null);
            try {
              if (c?.kind === 'edit') {
                if (t.trim() !== c.msg.text) await G.editMessage(group.id, channel.id, c.msg.id, t);
                return;
              }
              await G.send(
                group.id,
                channel.id,
                t,
                c
                  ? {
                      id: c.msg.id,
                      name: c.msg.from === S.uid ? 'Вы' : (group.members.find((m) => m.uid === c.msg.from)?.name ?? '?'),
                      text: previewText(c.msg.text).slice(0, 200),
                    }
                  : undefined,
              );
            } catch (e) {
              showToast(socialError(e));
              throw e;
            }
          }}
        />
      </Screen>
    );
  }

  if (group) {
    const free = S.friends.filter(
      (f) => f.state === 'friend' && !group.members.some((m) => m.uid === f.otherUid),
    );
    const text = group.channels.filter((c) => c.type === 'text');
    const voice = group.channels.filter((c) => c.type === 'voice');
    const members = [...group.members].sort(
      (a, b) =>
        Number(b.uid === group.owner) - Number(a.uid === group.owner) ||
        Number(Boolean(S.presence[b.uid])) - Number(Boolean(S.presence[a.uid])),
    );
    const role = (uid: string): string =>
      uid === group.owner ? 'Владелец' : (group.admins.find((a) => a.uid === uid)?.title ?? '');
    return (
      <Screen
        key={group.id}
        title={group.name}
        sub={people(group.members.length)}
        lead={<GroupTile id={group.id} icon={group.icon} size={40} />}
        back={() => setGid(null)}
      >
        <div className="scroll group">
          {text.length > 0 && (
            <section>
              <h3>Текстовые каналы</h3>
              <div className="gcard">
                {text.map((c) => (
                  <button
                    key={c.id}
                    className="srow"
                    onClick={() => G.setOpen({ gid: group.id, cid: c.id })}
                  >
                    <span className="chip" style={{ background: '#2ea6ff26', color: '#4db4ff' }}>
                      <Hash size={20} />
                    </span>
                    <span className="row-main">
                      <b>{c.name}</b>
                    </span>
                    {G.unread.has(`${group.id}/${c.id}`) && <i className="dot" />}
                  </button>
                ))}
              </div>
            </section>
          )}

          {voice.length > 0 && (
            <section>
              <h3>Голосовые каналы</h3>
              {voice.map((c) => {
                const here = group.voice[c.id] ?? [];
                const mine = V.room?.gid === group.id && V.room.cid === c.id;
                return (
                  <button
                    key={c.id}
                    className={`vc${here.length ? ' busy' : ''}${mine ? ' mine' : ''}`}
                    disabled={mine}
                    onClick={() =>
                      run(V.join({ gid: group.id, cid: c.id, label: `${group.name} · ${c.name}` }))
                    }
                  >
                    <span className="vc-icon">
                      <Volume2 size={22} />
                    </span>
                    <span className="vc-main">
                      <b>{c.name}</b>
                      <small>{here.length ? people(here.length) : 'Пока никого'}</small>
                    </span>
                    <span className="vc-join">{mine ? 'Вы здесь' : 'Войти'}</span>
                    {here.length > 0 && (
                      <span className="vc-faces">
                        {here.map((m) => (
                          <span key={m.uid} className="vc-face">
                            <Avatar uid={m.uid} name={m.name} size={30} />
                            {m.name}
                          </span>
                        ))}
                      </span>
                    )}
                  </button>
                );
              })}
            </section>
          )}

          <section>
            <h3>Участники · {group.members.length}</h3>
            <div className="gcard">
              {members.map((m) => (
                <div key={m.uid} className="srow">
                  <Avatar uid={m.uid} name={m.name} size={40} online={Boolean(S.presence[m.uid])} />
                  <span className="row-main">
                    <b>{m.uid === S.uid ? `${m.name} (вы)` : m.name}</b>
                    <small>{S.presence[m.uid] ? 'в сети' : 'не в сети'}</small>
                  </span>
                  {role(m.uid) && <span className="tag">{role(m.uid)}</span>}
                </div>
              ))}
            </div>
          </section>

          {free.length > 0 && (
            <section>
              <h3>Пригласить друзей</h3>
              <div className="gcard">
                {free.map((f) => (
                  <button key={f.id} className="srow" onClick={() => run(G.invite(group.id, f))}>
                    <Avatar uid={f.otherUid} name={f.name} size={40} />
                    <span className="row-main">
                      <b>{f.name}</b>
                    </span>
                    <span className="pill">
                      <UserPlus size={16} /> Позвать
                    </span>
                  </button>
                ))}
              </div>
            </section>
          )}
        </div>
      </Screen>
    );
  }

  return null;
}
function FriendChat(): JSX.Element | null {
  const S = useSocial();
  const activeClock = useActivityClock();
  const V = useVoice();
  const friend = S.friends.find((f) => f.id === S.activeChat);
  const [compose, setCompose] = useState<{ kind: 'reply' | 'edit'; msg: ChatMessage } | null>(null);
  const [fill, setFill] = useState({ text: '', n: 0 });
  useEffect(() => setCompose(null), [S.activeChat]);

  if (friend) {
    const label = (m: ChatMessage): string => (m.from === friend.otherUid ? friend.name : 'Вы');
    return (
      <Screen
        title={friend.name}
        sub={S.peerTyping ? <span className="chat-typing-status" aria-live="polite">печатает…</span> : activityLabel(S.lastActive[friend.otherUid], activeClock, Boolean(S.presence[friend.otherUid]), S.diagnosticsEnabled)}
        lead={<Avatar uid={friend.otherUid} name={friend.name} size={40} />}
        back={() => S.setActiveChat(null)}
        action={
          <button className="icon" aria-label="Позвонить" onClick={() => run(V.call(friend))}>
            <Phone />
          </button>
        }
      >
        {S.messagesLoading && (
          <div className="chat-skel">
            {[70, 45, 80, 55, 65].map((w, i) => (
              <i key={i} className={i % 2 ? 'mine' : ''} style={{ width: `${w}%` }} />
            ))}
          </div>
        )}
        <Messages
          chat={friend.id}
          list={S.messages}
          name={() => friend.name}
          dm={{
            peerRead: S.peerRead,
            onReact: (m, e) => void S.react(friend, m, e).catch((err) => showToast(socialError(err))),
            onDelete: (m) => void S.deleteMessage(friend, m.id).catch((err) => showToast(socialError(err))),
            onReply: (m) => setCompose({ kind: 'reply', msg: m }),
            onEdit: (m) => {
              setCompose({ kind: 'edit', msg: m });
              setFill((f) => ({ text: m.text, n: f.n + 1 }));
            },
          }}
        />
        <ChatInput
          key={friend.id}
          placeholder="Сообщение"
          onTyping={S.typing}
          draftKey={friend.id}
          prefill={fill}
          banner={
            compose
              ? {
                  kind: compose.kind,
                  title: compose.kind === 'edit' ? 'Изменить сообщение' : `Ответ: ${label(compose.msg)}`,
                  text: previewText(compose.msg.text),
                }
              : undefined
          }
          onCancelBanner={() => {
            if (compose?.kind === 'edit') setFill((f) => ({ text: '', n: f.n + 1 }));
            setCompose(null);
          }}
          onSend={async (t) => {
            const c = compose;
            setCompose(null);
            try {
              if (c?.kind === 'edit') {
                if (t.trim() !== c.msg.text) await S.editMessage(friend, c.msg.id, t);
                return;
              }
              await S.send(
                friend,
                t,
                c ? { id: c.msg.id, name: label(c.msg), text: previewText(c.msg.text).slice(0, 200) } : undefined,
              );
            } catch (e) {
              showToast(socialError(e));
              throw e;
            }
          }}
        />
      </Screen>
    );
  }

  return null;
}

const FILTERS = { all: 'Все', friends: 'Личные', groups: 'Группы', unread: 'Новые' };

/** Список чатов или контактов: заголовок, поиск, фильтры и строки. */
function ChatList({ contacts, setGid }: { contacts: boolean; setGid(id: string): void }): JSX.Element {
  const S = useSocial();
  const activeClock = useActivityClock();
  const G = useGroups();
  const V = useVoice();
  const [filter, setFilter] = useState<keyof typeof FILTERS>('all');
  const [query, setQuery] = useState('');
  const [adding, setAdding] = useState<'friend' | 'group' | null>(null);
  const [actionsOpen, setActionsOpen] = useState(false);
  const addButton = useRef<HTMLButtonElement>(null);
  const [cinema, setCinema] = useState(false);
  const canWatch = useCinemaAccess();
  useEffect(() => { if (!canWatch) setCinema(false); }, [canWatch]);
  useEffect(() => { if (S.activeChat || V.incoming.length) { setActionsOpen(false); setAdding(null); } }, [S.activeChat, V.incoming.length]);
  useEffect(() => {
    if (!adding || actionsOpen) return;
    const back = (event: Event): void => {
      if (event.defaultPrevented) return;
      event.preventDefault(); setAdding(null);
      addButton.current?.focus({ preventScroll: true });
    };
    window.addEventListener('timor-back', back);
    return () => window.removeEventListener('timor-back', back);
  }, [adding, actionsOpen]);
  const chooseAction = (action: ChatAction): void => {
    setActionsOpen(false);
    if (action === 'cinema') {
      setAdding(null);
      if (canWatch) setCinema(true);
    } else setAdding(action);
  };

  const friends = S.friends
    .filter((f) => f.state === 'friend')
    .map((f) => {
      const last = S.last[f.id];
      const online = activityOnline(S.lastActive[f.otherUid], activeClock, Boolean(S.presence[f.otherUid]), S.diagnosticsEnabled);
      return {
        key: f.id,
        group: false,
        name: f.name,
        sub: !contacts && last ? previewText(last.text) : activityLabel(S.lastActive[f.otherUid], activeClock, Boolean(S.presence[f.otherUid]), S.diagnosticsEnabled),
        at: last?.at ?? 0,
        unread: S.unread.has(f.id),
        icon: <Avatar uid={f.otherUid} name={f.name} size={54} online={online} />,
        open: () => S.setActiveChat(f.id),
      };
    });
  const groups = G.groups.map((g) => ({
    key: g.id,
    group: true,
    name: g.name,
    sub: `Участников: ${g.members.length}`,
    at: 0,
    unread: g.channels.some((c) => G.unread.has(`${g.id}/${c.id}`)),
    icon: <GroupTile id={g.id} icon={g.icon} size={54} />,
    open: () => setGid(g.id),
  }));
  const rows = (contacts ? friends : [...friends, ...groups])
    .filter((r) => r.name.toLowerCase().includes(query.trim().toLowerCase()))
    .filter(
      (r) =>
        contacts ||
        filter === 'all' ||
        (filter === 'unread' ? r.unread : r.group === (filter === 'groups')),
    )
    .sort((a, b) => (contacts ? a.name.localeCompare(b.name) : b.at - a.at));
  const fresh = [...friends, ...groups].filter((r) => r.unread).length;

  return (
    <>
      <header className="top">
        <h1>{contacts ? 'Контакты' : 'Чаты'}</h1>
        <button ref={addButton} className="icon add" aria-label="Добавить"
          aria-haspopup={contacts ? undefined : 'menu'} aria-controls={actionsOpen ? 'chat-actions-menu' : undefined}
          aria-expanded={contacts ? Boolean(adding) : actionsOpen}
          onClick={() => {
            if (contacts) setAdding(value => value ? null : 'friend');
            else { setAdding(null); setActionsOpen(open => !open); }
          }}>
          <Plus aria-hidden="true" />
        </button>
      </header>
      <div className="scroll">
        {cinema && canWatch && <Cinema onClose={() => setCinema(false)} />}
        {!contacts && actionsOpen && addButton.current &&
          <ChatActionsMenu anchor={addButton.current} canWatch={canWatch} onAction={chooseAction} onClose={() => setActionsOpen(false)} />}
        {adding === 'friend' &&
          <Line key="add-friend" hint="Ник друга" button="Добавить" autoFocus onSend={async (n) => { await S.addFriend(n); setAdding(null); }} />}
        {adding === 'group' && !contacts &&
          <Line key="new-group" hint="Название группы" button="Создать" autoFocus onSend={async (n) => { await G.createGroup(n); setAdding(null); }} />}
        {!contacts && <ServicePreview nativeIcon={<Pickaxe size={27}/>}/>}
        <label className="search">
          <Search size={20} />
          <input type="search" placeholder="Поиск" value={query} onChange={(e) => setQuery(e.target.value)} />
        </label>
        {!contacts && (
          <div className="chips">
            {(Object.keys(FILTERS) as (keyof typeof FILTERS)[]).map((k) => (
              <button key={k} className={filter === k ? 'on' : ''} onClick={() => setFilter(k)}>
                {FILTERS[k]}
                {k === 'unread' && fresh > 0 && <em>{fresh}</em>}
              </button>
            ))}
          </div>
        )}
        {V.missed.map((m) => (
          <button key={m.from} className="card" onClick={() => run(V.dismissMissed(m.from))}>
            Пропущенный звонок от {m.name} ✕
          </button>
        ))}
        {G.invites.map((i) => (
          <div key={i.gid} className="card">
            {i.fromName} зовёт в «{i.name}»
            <div className="row">
              <button className="primary" onClick={() => run(G.accept(i))}>Вступить</button>
              <button onClick={() => run(G.decline(i))}>Отклонить</button>
            </div>
          </div>
        ))}
        {S.friends
          .filter((f) => f.state !== 'friend')
          .map((f) => (
            <div key={f.id} className="card">
              {f.name}: {f.state === 'incoming' ? 'хочет в друзья' : 'заявка отправлена'}
              <div className="row">
                {f.state === 'incoming' && (
                  <button className="primary" onClick={() => run(S.accept(f))}>Принять</button>
                )}
                <button onClick={() => run(S.remove(f))}>
                  {f.state === 'incoming' ? 'Отклонить' : 'Отменить'}
                </button>
              </div>
            </div>
          ))}
        {rows.map((r) => (
          <button key={r.key} className="item" onClick={() => { setAdding(null); setActionsOpen(false); r.open(); }}>
            {r.icon}
            <span className="who">
              <b>{r.name}</b>
              <small>{r.sub}</small>
            </span>
            <span className="meta">
              {r.at > 0 && <small>{time(r.at)}</small>}
              {r.unread && <i />}
            </span>
          </button>
        ))}
        {!rows.length && (
          <p className="empty">{query ? 'Ничего не нашлось.' : 'Пока пусто. Нажмите «+», чтобы добавить.'}</p>
        )}
      </div>
    </>
  );
}

// Settings is an optional post-login tab. Do not initialize its modules before
// login or while opening chat/calls; the call UI stays outside Suspense.
const SettingsTab = lazy(() => import('./SettingsTab').then(m => ({ default: m.SettingsTab })));
class SettingsLoadBoundary extends Component<{ children: ReactNode; onChats: () => void }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError(): { failed: boolean } { return { failed: true }; }
  render(): ReactNode {
    if (this.state.failed) return <div className="empty" role="alert"><p>Не удалось открыть настройки. Перезапустите приложение и попробуйте снова.</p><button className="primary" onClick={this.props.onChats}>К чатам</button></div>;
    return this.props.children;
  }
}

export function App(): JSX.Element {
  const S = useSocial();
  const V = useVoice();
  const [showPermissions, setShowPermissions] = useState(shouldExplainPermissions);
  const closePermissions = (): void => { rememberPermissionExplanation(); setShowPermissions(false); };
  const [tab, setTab] = useState<'contacts' | 'chats' | 'settings'>('chats');
  const [gid, setGid] = useState<string | null>(null);
  const [toast, setToast] = useState('');
  useNative();
  useEffect(() => {
    const viewport = window.visualViewport;
    const updateViewport = (): void => {
      const height = Math.round(viewport?.height ?? window.innerHeight);
      document.documentElement.style.setProperty('--app-height', `${height}px`);
    };
    updateViewport();
    viewport?.addEventListener('resize', updateViewport);
    window.addEventListener('resize', updateViewport);
    return () => {
      viewport?.removeEventListener('resize', updateViewport);
      window.removeEventListener('resize', updateViewport);
      document.documentElement.style.removeProperty('--app-height');
    };
  }, []);

  useEffect(() => {
    showToast = setToast;
    onToast(setToast);
  }, []);
  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(''), 5000);
    return () => window.clearTimeout(t);
  }, [toast]);

  return (
    <div className="app">
      <Splash ready={S.status !== 'loading'} />
      <UpdateBar />
      {S.status !== 'ready' ? (
        <Login />
      ) : (
        <>
          <div className="shell">
            <main key={tab}>
              {tab === 'settings' ? (
                <>
                  <header className="top">
                    <h1>Настройки</h1>
                  </header>
                  <SettingsLoadBoundary onChats={() => setTab('chats')}>
                    <Suspense fallback={<p className="empty" role="status" aria-live="polite">Открываем настройки…</p>}>
                      <SettingsTab />
                    </Suspense>
                  </SettingsLoadBoundary>
                </>
              ) : (
                <>
                  {/* список не пересоздаётся: чат просто лежит поверх него */}
                  <ChatList key={tab} contacts={tab === 'contacts'} setGid={setGid} />
                  {S.activeChat ? <FriendChat /> : gid ? <GroupsTab gid={gid} setGid={setGid} /> : null}
                </>
              )}
            </main>
          </div>
          <nav>
            {(
              [
                ['contacts', 'Контакты', Users],
                ['chats', 'Чаты', MessageCircle],
                ['settings', 'Настройки', Settings],
              ] as const
            ).map(([id, label, Icon]) => (
              <button key={id} className={tab === id ? 'on' : ''} aria-current={tab === id ? 'page' : undefined} onClick={() => setTab(id)}>
                <span>
                  <Icon />
                  {id === 'chats' && S.unread.size > 0 && <em>{S.unread.size}</em>}
                </span>
                {label}
              </button>
            ))}
          </nav>
          <CallScreen run={run} />
          <IncomingScreen run={run} />
          <DeviceDiagnostics blocked={showPermissions} />
          {showPermissions && !V.room && !V.incoming.length && <PermissionOnboarding onClose={closePermissions} />}
        </>
      )}
      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}
