import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useSocial } from '../renderer/social/SocialProvider';
import { useGroups } from '../renderer/social/GroupsProvider';
import { useVoice } from '../renderer/social/VoiceProvider';
import { socialError } from '../renderer/social/errors';
import { APP_VERSION } from '../shared/config';
import { onToast } from './store';
import { SettingsTab } from './SettingsTab';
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
  return (
    <div className="screen">
      <header>
        <button onClick={back}>←</button>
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
  list: { id: string; from: string; text: string }[];
  name(uid: string): string;
}): JSX.Element {
  const S = useSocial();
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => end.current?.scrollIntoView(), [list.length]);
  return (
    <div className="scroll">
      {list.map((m) => (
        <div key={m.id} className={m.from === S.uid ? 'msg mine' : 'msg'}>
          {m.from !== S.uid && <b>{name(m.from)}</b>}
          {m.text}
        </div>
      ))}
      <div ref={end} />
    </div>
  );
}

function RemoteVideo({ stream }: { stream: MediaStream }): JSX.Element {
  return (
    <video
      autoPlay
      playsInline
      muted
      ref={(v) => {
        if (v && v.srcObject !== stream) v.srcObject = stream;
      }}
    />
  );
}

function CallBar(): JSX.Element | null {
  const V = useVoice();
  if (!V.room) return null;
  const st = V.state;
  return (
    <div className="callbar">
      {st?.stream && <RemoteVideo stream={st.stream} />}
      {st?.peers.map((p) => p.video && p.stream && <RemoteVideo key={p.uid} stream={p.stream} />)}
      <b>{V.calling ? `Звоним: ${V.calling.name}…` : V.room.label}</b>
      <small>{st?.micError || st?.peers.map((p) => p.name).join(', ') || 'Пока никого нет'}</small>
      <div className="row">
        <button onClick={V.toggleMute}>{st?.muted ? 'Вкл. микрофон' : 'Выкл. микрофон'}</button>
        <button onClick={V.toggleDeafen}>{st?.deafened ? 'Вкл. звук' : 'Выкл. звук'}</button>
        <button onClick={() => run(V.setVideo(st?.video ? null : 'camera'))}>
          {st?.video ? 'Выкл. камеру' : 'Камера'}
        </button>
        <button className="danger" onClick={() => run(V.leave())}>
          Завершить
        </button>
      </div>
    </div>
  );
}

function Incoming(): JSX.Element | null {
  const V = useVoice();
  const c = V.incoming[0];
  if (!c) return null;
  return (
    <div className="incoming">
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

function GroupsTab(): JSX.Element {
  const S = useSocial();
  const G = useGroups();
  const V = useVoice();
  const [gid, setGid] = useState<string | null>(null);
  const group = G.groups.find((g) => g.id === gid);
  const channel = group?.channels.find((c) => c.id === G.open?.cid && group.id === G.open.gid);

  if (group && channel) {
    return (
      <Screen title={`# ${channel.name}`} back={() => G.setOpen(null)}>
        <Messages list={G.chat} name={(u) => group.members.find((m) => m.uid === u)?.name ?? '?'} />
        <Line hint="Сообщение" button="➤" onSend={(t) => G.send(group.id, channel.id, t)} />
      </Screen>
    );
  }

  if (group) {
    const free = S.friends.filter(
      (f) => f.state === 'friend' && !group.members.some((m) => m.uid === f.otherUid),
    );
    return (
      <Screen title={group.name} back={() => setGid(null)}>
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
          <span>{g.name}</span>
          {g.channels.some((c) => G.unread.has(`${g.id}/${c.id}`)) && <i />}
        </button>
      ))}
      <Line hint="Новая группа" button="Создать" onSend={(n) => G.createGroup(n)} />
    </div>
  );
}

function FriendsTab(): JSX.Element {
  const S = useSocial();
  const V = useVoice();
  const friend = S.friends.find((f) => f.id === S.activeChat);

  if (friend) {
    return (
      <Screen
        title={friend.name}
        back={() => S.setActiveChat(null)}
        action={<button onClick={() => run(V.call(friend))}>📞</button>}
      >
        <Messages list={S.messages} name={() => friend.name} />
        <Line hint="Сообщение" button="➤" onSend={(t) => S.send(friend, t)} />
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
            <span>
              {f.name}
              {S.presence[f.otherUid] && <em> · в сети</em>}
            </span>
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
      <button onClick={() => run(S.logout())}>Выйти ({S.name})</button>
      <small>Версия {APP_VERSION}</small>
    </div>
  );
}

export function App(): JSX.Element {
  const S = useSocial();
  const G = useGroups();
  const [tab, setTab] = useState<'groups' | 'friends' | 'settings'>('groups');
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

  const inside = tab === 'groups' ? G.open : S.activeChat;

  return (
    <div className="app">
      <UpdateBar />
      {S.status !== 'ready' ? (
        <Login />
      ) : (
        <>
          <div className="shell">
          <main>
            {tab === 'groups' ? <GroupsTab /> : tab === 'friends' ? <FriendsTab /> : <SettingsTab />}
          </main>
          {(tab === 'settings' || !inside) && (
            <nav>
              <button className={tab === 'groups' ? 'on' : ''} onClick={() => setTab('groups')}>
                Группы
              </button>
              <button className={tab === 'friends' ? 'on' : ''} onClick={() => setTab('friends')}>
                Друзья
              </button>
              <button className={tab === 'settings' ? 'on' : ''} onClick={() => setTab('settings')}>
                Настройки
              </button>
            </nav>
          )}
          </div>
          <CallBar />
          <Incoming />
        </>
      )}
      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}
