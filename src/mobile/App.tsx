import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useSocial } from '../renderer/social/SocialProvider';
import { useGroups } from '../renderer/social/GroupsProvider';
import { useVoice } from '../renderer/social/VoiceProvider';
import { socialError } from '../renderer/social/errors';
import { onToast } from './store';
import { SettingsTab } from './SettingsTab';
import { Avatar, GroupTile } from '../renderer/components/Avatar';
import { CallBar } from './CallBar';
import { ChatInput, MessageRow, dayLabel, time } from '../renderer/components/chatBits';
import { previewText } from '../renderer/components/media';
import { UpdateBar } from './update';
import { googleLogin, useNative } from './native';

/** Выполняет действие и показывает ошибку, если оно не удалось. */
let showToast: (t: string) => void = () => undefined;
const run = (p: Promise<unknown>): void => void p.catch((e) => showToast(socialError(e)));

/** Одна строка ввода с кнопкой. */
function Line({
  hint,
  button,
  onSend,
}: {
  hint: string;
  button: string;
  onSend(text: string): Promise<unknown>;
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
  /** Проверяем поля до запроса, чтобы сказать, что именно не заполнено. */
  const withFields = (action: () => Promise<unknown>): void => {
    if (!/^\S+@\S+\.\S+$/.test(email.trim()))
      showToast('Впишите почту целиком, например name@gmail.com.');
    else if (password.length < 6) showToast('Пароль должен быть не короче 6 символов.');
    else run(action());
  };
  return (
    <div className="login">
      <h1>TimorLauncher</h1>
      {S.status === 'loading' && <p>Загрузка…</p>}
      {S.status === 'needName' && (
        <Line hint="Придумайте ник" button="Готово" onSend={(n) => S.chooseName(n)} />
      )}
      {S.status === 'signedOut' && (
        <>
          <button className="primary" onClick={() => run(googleLogin())}>
            Войти через Google
          </button>
          <input
            type="email"
            placeholder="Почта"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
          <input
            type="password"
            placeholder="Пароль"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          <button className="primary" onClick={() => withFields(() => S.login(email, password))}>
            Войти
          </button>
          <button onClick={() => withFields(() => S.register(email, password))}>
            Зарегистрироваться
          </button>
          <button
            onClick={() =>
              run(S.resetPassword(email).then(() => showToast('Письмо отправлено на почту.')))
            }
          >
            Забыли пароль?
          </button>
        </>
      )}
    </div>
  );
}

function Screen({
  title,
  back,
  action,
  children,
}: {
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
        <button onClick={close}>←</button>
        <h2>{title}</h2>
        {action}
      </header>
      {children}
    </div>
  );
}

function Messages({
  list,
  name,
}: {
  list: { id: string; from: string; text: string; at: number }[];
  name(uid: string): string;
}): JSX.Element {
  const S = useSocial();
  const end = useRef<HTMLDivElement>(null);
  // сразу рисуем только последние сообщения, иначе открытие и выход тормозят
  const [count, setCount] = useState(40);
  const shown = list.slice(-count);
  const newest = list[list.length - 1]?.id;
  useEffect(() => {
    const box = end.current?.parentElement;
    if (box) box.scrollTop = box.scrollHeight;
  }, [newest]);
  return (
    <div className="scroll">
      {list.length > count && <button onClick={() => setCount(count + 40)}>Показать раньше</button>}
      {shown.map((m, i) => {
        const prev = shown[i - 1];
        const day = !prev || dayLabel(prev.at) !== dayLabel(m.at) ? dayLabel(m.at) : undefined;
        return (
          <MessageRow
            key={m.id}
            mine={m.from === S.uid}
            uid={m.from}
            name={name(m.from)}
            text={m.text}
            at={m.at}
            day={day}
            head={Boolean(day) || prev?.from !== m.from}
          />
        );
      })}
      <div ref={end} />
    </div>
  );
}

function Incoming(): JSX.Element | null {
  const V = useVoice();
  const c = V.incoming[0];
  if (!c) return null;
  return (
    <div className="incoming">
      <div className="pulse">
        <Avatar uid={c.from} name={c.name} size={120} />
      </div>
      <h2>{c.name}</h2>
      <p>Входящий звонок</p>
      <button className="primary" onClick={() => run(V.accept(c))}>
        Ответить
      </button>
      <button className="danger" onClick={() => run(V.decline(c))}>
        Отклонить
      </button>
    </div>
  );
}

function GroupsTab({ gid, setGid }: { gid: string | null; setGid(id: string | null): void }): JSX.Element {
  const S = useSocial();
  const G = useGroups();
  const V = useVoice();
  const group = G.groups.find((g) => g.id === gid);
  const channel = group?.channels.find((c) => c.id === G.open?.cid && group.id === G.open.gid);

  if (group && channel) {
    return (
      <Screen key={channel.id} title={`# ${channel.name}`} back={() => G.setOpen(null)}>
        <Messages list={G.chat} name={(u) => group.members.find((m) => m.uid === u)?.name ?? '?'} />
        <ChatInput
          placeholder="Сообщение"
          onSend={(t) =>
            G.send(group.id, channel.id, t).catch((e) => {
              showToast(socialError(e));
              throw e;
            })
          }
        />
      </Screen>
    );
  }

  if (group) {
    const free = S.friends.filter(
      (f) => f.state === 'friend' && !group.members.some((m) => m.uid === f.otherUid),
    );
    return (
      <Screen key={group.id} title={group.name} back={() => setGid(null)}>
        <div className="scroll">
          {group.channels.map((c) => (
            <div key={c.id}>
              <button
                className="item"
                onClick={() =>
                  c.type === 'text'
                    ? G.setOpen({ gid: group.id, cid: c.id })
                    : run(V.join({ gid: group.id, cid: c.id, label: `${group.name} · ${c.name}` }))
                }
              >
                <span>
                  {c.type === 'text' ? '#' : '🔊'} {c.name}
                </span>
                {G.unread.has(`${group.id}/${c.id}`) && <i />}
              </button>
              {c.type === 'voice' && group.voice[c.id] && (
                <small>{group.voice[c.id]!.map((m) => m.name).join(', ')}</small>
              )}
            </div>
          ))}
          <h3>Участники: {group.members.length}</h3>
          <p>{group.members.map((m) => m.name).join(', ')}</p>
          {free.map((f) => (
            <button key={f.id} className="item" onClick={() => run(G.invite(group.id, f))}>
              Пригласить {f.name}
            </button>
          ))}
        </div>
      </Screen>
    );
  }

  return (
    <div className="scroll">
      {G.invites.map((i) => (
        <div key={i.gid} className="card">
          {i.fromName} зовёт в «{i.name}»
          <div className="row">
            <button className="primary" onClick={() => run(G.accept(i))}>
              Вступить
            </button>
            <button onClick={() => run(G.decline(i))}>Отклонить</button>
          </div>
        </div>
      ))}
      {G.groups.map((g) => (
        <button key={g.id} className="item" onClick={() => setGid(g.id)}>
          <GroupTile id={g.id} />
          <span>{g.name}</span>
          {g.channels.some((c) => G.unread.has(`${g.id}/${c.id}`)) && <i />}
        </button>
      ))}
      <Line hint="Новая группа" button="Создать" onSend={(n) => G.createGroup(n)} />
    </div>
  );
}

function FriendsTab({ list }: { list?: boolean }): JSX.Element {
  const S = useSocial();
  const V = useVoice();
  const friend = list ? undefined : S.friends.find((f) => f.id === S.activeChat);

  if (friend) {
    return (
      <Screen
        title={friend.name}
        back={() => S.setActiveChat(null)}
        action={<button onClick={() => run(V.call(friend))}>📞</button>}
      >
        <Messages list={S.messages} name={() => friend.name} />
        <ChatInput
          placeholder="Сообщение"
          onSend={(t) =>
            S.send(friend, t).catch((e) => {
              showToast(socialError(e));
              throw e;
            })
          }
        />
      </Screen>
    );
  }

  return (
    <div className="scroll">
      {V.missed.map((m) => (
        <button key={m.from} className="card" onClick={() => run(V.dismissMissed(m.from))}>
          Пропущенный звонок от {m.name} ✕
        </button>
      ))}
      {S.friends.map((f) =>
        f.state === 'friend' ? (
          <button key={f.id} className="item" onClick={() => S.setActiveChat(f.id)}>
            <Avatar uid={f.otherUid} name={f.name} size={44} online={!!S.presence[f.otherUid]} />
            <span className="who">
              <b>{f.name}</b>
              <small>
                {S.last[f.id]
                  ? previewText(S.last[f.id]!.text)
                  : S.presence[f.otherUid]
                    ? 'в сети'
                    : 'не в сети'}
              </small>
            </span>
            {S.last[f.id] && <small>{time(S.last[f.id]!.at)}</small>}
            {S.unread.has(f.id) && <i />}
          </button>
        ) : (
          <div key={f.id} className="card">
            {f.name}: {f.state === 'incoming' ? 'хочет в друзья' : 'заявка отправлена'}
            <div className="row">
              {f.state === 'incoming' && (
                <button className="primary" onClick={() => run(S.accept(f))}>
                  Принять
                </button>
              )}
              <button onClick={() => run(S.remove(f))}>
                {f.state === 'incoming' ? 'Отклонить' : 'Отменить'}
              </button>
            </div>
          </div>
        ),
      )}
      <Line hint="Ник друга" button="Добавить" onSend={(n) => S.addFriend(n)} />
    </div>
  );
}

export function App(): JSX.Element {
  const S = useSocial();
  const [tab, setTab] = useState<'chats' | 'settings'>('chats');
  const [gid, setGid] = useState<string | null>(null);
  const [toast, setToast] = useState('');
  useNative();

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
      <UpdateBar />
      {S.status !== 'ready' ? (
        <Login />
      ) : (
        <>
          <div className="shell">
          <main>
            {tab === 'settings' ? (
              <SettingsTab />
            ) : (
              <>
                {/* список не пересоздаётся: чат просто лежит поверх него */}
                <div className="scroll chats">
                  <GroupsTab gid={null} setGid={setGid} />
                  <FriendsTab list />
                </div>
                {S.activeChat ? <FriendsTab /> : gid ? <GroupsTab gid={gid} setGid={setGid} /> : null}
              </>
            )}
          </main>
            <nav>
              <button className={tab === 'chats' ? 'on' : ''} onClick={() => setTab('chats')}>
                Чаты
              </button>
              <button className={tab === 'settings' ? 'on' : ''} onClick={() => setTab('settings')}>
                Настройки
              </button>
            </nav>
          </div>
          <CallBar run={run} />
          <Incoming />
        </>
      )}
      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}
