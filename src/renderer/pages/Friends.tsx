import { useState, type FormEvent } from 'react';
import { useEffect } from 'react';
import { Check, MessageCircle, Pencil, Phone, Trash2, X } from 'lucide-react';
import { useLauncher } from '../store';
import { useSocial } from '../social/SocialProvider';
import { useVoice } from '../social/VoiceProvider';
import { socialError } from '../social/errors';
import type { Friendship } from '../social/model';
import { ChatPanel } from '../components/ChatPanel';
import { Avatar } from '../components/Avatar';
import { ProfileModal } from '../components/ProfileModal';
import { useProfile } from '../social/profiles';

function useRun(): [boolean, (fn: () => Promise<unknown>) => Promise<void>] {
  const L = useLauncher();
  const [busy, setBusy] = useState(false);
  return [
    busy,
    async (fn) => {
      setBusy(true);
      try {
        await fn();
      } catch (e) {
        L.toast('error', socialError(e));
      }
      setBusy(false);
    },
  ];
}

function SignIn(): JSX.Element {
  const L = useLauncher();
  const S = useSocial();
  const [busy, run] = useRun();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [creating, setCreating] = useState(false);

  const submit = (e: FormEvent): void => {
    e.preventDefault();
    void run(() => (creating ? S.register(email, password) : S.login(email, password)));
  };

  return (
    <form className="card auth-card stack" onSubmit={submit}>
      <h2>{creating ? 'Регистрация' : 'Вход'}</h2>
      <label className="field">
        Почта
        <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
      </label>
      <label className="field">
        Пароль
        <input
          type="password"
          required
          minLength={6}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
      </label>
      <button className="btn primary" type="submit" disabled={busy}>
        {creating ? 'Зарегистрироваться' : 'Войти'}
      </button>
      <button
        className="btn"
        type="button"
        disabled={busy}
        onClick={() => void run(S.loginWithGoogle)}
      >
        Войти через Google
      </button>
      {busy && (
        <small className="muted">
          Если открылся браузер, завершите вход там.{' '}
          <button
            className="link"
            type="button"
            onClick={() => void window.timor.auth.cancelGoogle()}
          >
            Отменить
          </button>
        </small>
      )}
      <button className="link" type="button" onClick={() => setCreating((c) => !c)}>
        {creating ? 'У меня уже есть аккаунт' : 'Создать аккаунт'}
      </button>
      {!creating && (
        <button
          className="link"
          type="button"
          onClick={() =>
            void run(async () => {
              if (!email) throw new Error('Сначала введите почту.');
              await S.resetPassword(email);
              L.toast('info', 'Если аккаунт есть, письмо отправлено. Проверьте и спам.');
            })
          }
        >
          Забыли пароль?
        </button>
      )}
      <small className="muted">Аккаунт нужен только для друзей. Играть можно без него.</small>
    </form>
  );
}

function ChooseName(): JSX.Element {
  const S = useSocial();
  const [busy, run] = useRun();
  const [name, setName] = useState('');
  return (
    <form
      className="card auth-card stack"
      onSubmit={(e) => {
        e.preventDefault();
        void run(() => S.chooseName(name));
      }}
    >
      <h2>Ник для друзей</h2>
      <p className="muted small">По нему вас будут искать. Изменить его потом нельзя.</p>
      <input maxLength={16} value={name} onChange={(e) => setName(e.target.value)} />
      <button className="btn primary" type="submit" disabled={busy || !name.trim()}>
        Сохранить
      </button>
      <button className="link" type="button" onClick={() => void run(S.logout)}>
        Выйти из аккаунта
      </button>
    </form>
  );
}

function List(): JSX.Element {
  const S = useSocial();
  const V = useVoice();
  const L = useLauncher();
  const [busy, run] = useRun();
  const [name, setName] = useState('');
  const [confirm, setConfirm] = useState<string | null>(null);
  const [profile, setProfile] = useState(false);
  const mine = useProfile(S.uid);

  const incoming = S.friends.filter((f) => f.state === 'incoming');
  const outgoing = S.friends.filter((f) => f.state === 'outgoing');
  // сначала те, кто в сети
  const friends = S.friends
    .filter((f) => f.state === 'friend')
    .sort(
      (a, b) => Number(Boolean(S.presence[b.otherUid])) - Number(Boolean(S.presence[a.otherUid])),
    );

  const removeButton = (f: Friendship, title: string): JSX.Element =>
    confirm === f.id ? (
      <button className="btn danger" disabled={busy} onClick={() => void run(() => S.remove(f))}>
        Точно?
      </button>
    ) : (
      <button className="icon-btn danger" title={title} onClick={() => setConfirm(f.id)}>
        <Trash2 size={15} />
      </button>
    );

  return (
    <div className="stack friends">
      <div className="profile-card card">
        <Avatar uid={S.uid} name={S.name} size={64} online />
        <div className="grow profile-card-text">
          <b>{S.name}</b>
          <small className="muted">{mine.about || 'Добавьте пару слов о себе в профиле'}</small>
        </div>
        <button className="btn" onClick={() => setProfile(true)}>
          <Pencil size={15} /> Профиль
        </button>
        <button className="btn" onClick={() => void run(S.logout)}>
          Выйти
        </button>
      </div>
      {profile && <ProfileModal onClose={() => setProfile(false)} />}
      <form
        className="row"
        onSubmit={(e) => {
          e.preventDefault();
          void run(async () => {
            await S.addFriend(name);
            setName('');
            L.toast('success', 'Заявка отправлена.');
          });
        }}
      >
        <input
          className="grow"
          placeholder="Ник друга"
          maxLength={16}
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <button className="btn primary" type="submit" disabled={busy || !name.trim()}>
          Добавить в друзья
        </button>
      </form>

      {incoming.length > 0 && <h3>Входящие заявки</h3>}
      <ul className="list">
        {incoming.map((f) => (
          <li key={f.id}>
            <Avatar uid={f.otherUid} name={f.name} size={36} />
            <span className="grow">{f.name}</span>
            <button
              className="btn primary"
              disabled={busy}
              onClick={() => void run(() => S.accept(f))}
            >
              <Check size={15} /> Принять
            </button>
            <button
              className="icon-btn danger"
              title="Отклонить"
              onClick={() => void run(() => S.remove(f))}
            >
              <X size={15} />
            </button>
          </li>
        ))}
      </ul>

      <h3>Друзья</h3>
      {friends.length === 0 && <p className="muted">Пока никого. Добавьте друга по нику.</p>}
      <ul className="list">
        {friends.map((f) => {
          const p = S.presence[f.otherUid];
          const unread = S.unread.has(f.id);
          const lastMsg = S.last[f.id];
          const preview = lastMsg ? `${lastMsg.from === S.uid ? 'Вы: ' : ''}${lastMsg.text}` : '';
          const status = p ? (p.state === 'playing' ? `Играет: ${p.game}` : 'В сети') : 'Не в сети';
          const sub = unread
            ? preview || status
            : p?.state === 'playing'
              ? status
              : preview || status;
          return (
            <li key={f.id} className={unread ? 'unread' : ''}>
              <span className="av-holder">
                <Avatar uid={f.otherUid} name={f.name} size={42} online={Boolean(p)} />
                {unread && <i className="av-badge" aria-label="Новое сообщение" />}
              </span>
              <span className="grow friend-text">
                <b>{f.name}</b>
                <small className={unread ? 'preview new' : 'muted'}>{sub}</small>
              </span>
              <button
                className="icon-btn"
                title={p ? 'Позвонить' : 'Друг не в сети'}
                disabled={!p || V.joining || Boolean(V.calling)}
                onClick={() => void V.call(f)}
              >
                <Phone size={16} />
              </button>
              <button
                className={`icon-btn chat-open${S.activeChat === f.id ? ' active' : ''}`}
                title="Написать"
                onClick={() => S.setActiveChat(S.activeChat === f.id ? null : f.id)}
              >
                <MessageCircle size={16} />
                {S.unread.has(f.id) && <i className="chat-dot" />}
              </button>
              {removeButton(f, 'Удалить из друзей')}
            </li>
          );
        })}
      </ul>

      {outgoing.length > 0 && <h3>Ваши заявки</h3>}
      <ul className="list">
        {outgoing.map((f) => (
          <li key={f.id}>
            <Avatar uid={f.otherUid} name={f.name} size={36} />
            <span className="grow">{f.name}</span>
            <small className="muted">ожидает ответа</small>
            {removeButton(f, 'Отозвать заявку')}
          </li>
        ))}
      </ul>
    </div>
  );
}

export function Friends(): JSX.Element {
  const S = useSocial();
  const { setActiveChat } = S;
  // уходя со страницы, чат закрываем: новые сообщения снова приходят уведомлением
  useEffect(() => () => setActiveChat(null), [setActiveChat]);
  const chatFriend = S.friends.find((f) => f.id === S.activeChat && f.state === 'friend');
  return (
    <div className="page">
      <h1>Друзья</h1>
      {S.error && <p className="error-text">{S.error}</p>}
      {S.status === 'loading' && <p className="muted">Подключение…</p>}
      {S.status === 'signedOut' && <SignIn />}
      {S.status === 'needName' && <ChooseName />}
      {S.status === 'ready' && (
        <div className={`friends-layout${chatFriend ? ' with-chat' : ''}`}>
          <List />
          {chatFriend && <ChatPanel friend={chatFriend} />}
        </div>
      )}
    </div>
  );
}
