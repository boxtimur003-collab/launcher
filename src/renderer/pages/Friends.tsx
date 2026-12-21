import { Cinema, useCinemaAccess } from '../components/Cinema';
import { GroupTile } from '../components/Avatar';
import { useState, type FormEvent } from 'react';
import { useEffect } from 'react';
import { Check, Ghost, LogOut, Pencil, PhoneMissed, Plus, Search, Users, X } from 'lucide-react';
import { useLauncher } from '../store';
import { useSocial } from '../social/SocialProvider';
import { useVoice } from '../social/VoiceProvider';
import { socialError } from '../social/errors';
import { describePlaying, joinTarget } from '../../shared/activity';
import { JoinModal } from '../components/JoinModal';
import { dayLabel, time } from '../components/chatBits';
import type { Friendship } from '../social/model';
import { ChatPanel } from '../components/ChatPanel';
import { Avatar } from '../components/Avatar';
import { OwnerName } from '../components/OwnerName';
import { ProfileModal } from '../components/ProfileModal';
import { useProfile } from '../social/profiles';
import { previewText } from '../components/media';
import { useGroups } from '../social/GroupsProvider';
import { Groups } from './Groups';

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

/** Время последнего сообщения: сегодня — часы и минуты, иначе дата. */
function shortWhen(ms: number): string {
  if (!ms) return '';
  return dayLabel(ms) === 'Сегодня'
    ? time(ms)
    : dayLabel(ms) === 'Вчера'
      ? 'Вчера'
      : new Date(ms).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' });
}

function Side({
  group,
  onGroup,
}: {
  group: string | null;
  onGroup(id: string | null): void;
}): JSX.Element {
  const G = useGroups();
  const S = useSocial();
  const V = useVoice();
  const L = useLauncher();
  const [busy, run] = useRun();
  const [name, setName] = useState('');
  const [adding, setAdding] = useState(false);
  const [query, setQuery] = useState('');
  const [profile, setProfile] = useState(false);
  const [cinema, setCinema] = useState(false);
  const canWatch = useCinemaAccess();
  const [join, setJoin] = useState<Friendship | null>(null);
  const mine = useProfile(S.uid);

  const incoming = S.friends.filter((f) => f.state === 'incoming');
  const outgoing = S.friends.filter((f) => f.state === 'outgoing');
  const q = query.trim().toLowerCase();
  // как в Telegram: сверху те, с кем общались недавно; без переписки — сначала те, кто в сети
  const friends = S.friends
    .filter((f) => f.state === 'friend' && f.name.toLowerCase().includes(q))
    .sort(
      (a, b) =>
        (S.last[b.id]?.at ?? 0) - (S.last[a.id]?.at ?? 0) ||
        Number(Boolean(S.presence[b.otherUid])) - Number(Boolean(S.presence[a.otherUid])) ||
        a.name.localeCompare(b.name),
    );
  const joinFriend = join ? S.friends.find((f) => f.id === join.id) : undefined;
  const joinPresence = joinFriend ? S.presence[joinFriend.otherUid] : undefined;

  return (
    <aside className="tg-side card">
      <header className="tg-side-head">
        <button className="tg-me" title="Мой профиль" onClick={() => setProfile(true)}>
          <Avatar uid={S.uid} name={S.name} size={40} online={!L.settings?.ownerHidden} />
          <span className="grow tg-me-text">
            <span className="tg-me-name">
              <OwnerName uid={S.uid ?? ''} name={S.name} />
            </span>
            <small className="muted me-status">
              {L.settings?.ownerHidden && <Ghost size={13} aria-label="Скрытый режим" />}{' '}
              {mine.about || (L.settings?.ownerHidden ? 'Скрыт' : 'В сети')}
            </small>
          </span>
          <Pencil size={14} className="muted" />
        </button>
        <button
          className={`icon-btn${adding ? ' active' : ''}`}
          title="Добавить"
          onClick={() => setAdding((a) => !a)}
        >
          <Plus size={18} />
        </button>
        <button className="icon-btn" title="Выйти из аккаунта" onClick={() => void run(S.logout)}>
          <LogOut size={17} />
        </button>
      </header>
      {profile && <ProfileModal onClose={() => setProfile(false)} />}
      {joinFriend && joinPresence && (
        <JoinModal friend={joinFriend} presence={joinPresence} onClose={() => setJoin(null)} />
      )}

      {cinema && <Cinema onClose={() => setCinema(false)} />}
      {adding && canWatch && (
        <button className="btn" onClick={() => setCinema(true)}>
          🎬 Кинозал
        </button>
      )}
      {adding && (
        <form
          className="tg-add-form"
          onSubmit={(e) => {
            e.preventDefault();
            void run(async () => {
              await S.addFriend(name);
              setName('');
              setAdding(false);
              L.toast('success', 'Заявка отправлена.');
            });
          }}
        >
          <input
            autoFocus
            placeholder="Ник друга"
            maxLength={16}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <button className="btn primary" type="submit" disabled={busy || !name.trim()}>
            Отправить
          </button>
        </form>
      )}

      <label className="tg-search">
        <Search size={15} />
        <input placeholder="Поиск" value={query} onChange={(e) => setQuery(e.target.value)} />
      </label>

      <div className="tg-scroll">
        <ul className="tg-list">
          {G.groups
            .filter((g) => g.name.toLowerCase().includes(query.trim().toLowerCase()))
            .map((g) => {
              const unread = g.channels.some((c) => G.unread.has(`${g.id}/${c.id}`));
              return (
                <li key={g.id}>
                  <button
                    className={`tg-chat${group === g.id ? ' active' : ''}`}
                    onClick={() => onGroup(g.id)}
                  >
                    <GroupTile id={g.id} size={52} icon={g.icon} />
                    <span className="grow tg-chat-text">
                      <span className="tg-chat-top">
                        <b>{g.name}</b>
                      </span>
                      <span className="tg-chat-bottom">
                        <small className="tg-sub muted">
                          Группа, участников: {g.members.length}
                        </small>
                        {unread && <i className="tg-unread" aria-label="Новое сообщение" />}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
        </ul>
        <div className="row tg-group-actions">
          <button className="btn" onClick={() => onGroup('create')}>
            Создать группу
          </button>
          {G.invites.length > 0 && (
            <button className="btn primary" onClick={() => onGroup('invites')}>
              Приглашения: {G.invites.length}
            </button>
          )}
        </div>
        {incoming.length > 0 && <h4 className="tg-label">Заявки в друзья</h4>}
        {incoming.map((f) => (
          <div key={f.id} className="tg-request">
            <Avatar uid={f.otherUid} name={f.name} size={44} />
            <span className="grow">
              <OwnerName uid={f.otherUid} name={f.name} />
              <small className="muted">хочет добавить вас в друзья</small>
            </span>
            <button
              className="icon-btn ok"
              title="Принять"
              disabled={busy}
              onClick={() => void run(() => S.accept(f))}
            >
              <Check size={16} />
            </button>
            <button
              className="icon-btn danger"
              title="Отклонить"
              onClick={() => void run(() => S.remove(f))}
            >
              <X size={16} />
            </button>
          </div>
        ))}

        <ul className="tg-list">
          {friends.map((f) => {
            const p = S.presence[f.otherUid];
            const lastMsg = S.last[f.id];
            const missed = V.missed.find((m) => m.from === f.otherUid);
            const unread = S.unread.has(f.id);
            const preview = lastMsg
              ? `${lastMsg.from === S.uid ? 'Вы: ' : ''}${previewText(lastMsg.text)}`
              : '';
            let sub: string;
            let tone: 'new' | 'missed' | 'playing' | 'muted';
            if (missed) {
              sub = 'Пропущенный звонок';
              tone = 'missed';
            } else if (unread && preview) {
              sub = preview;
              tone = 'new';
            } else if (p?.state === 'playing') {
              sub = describePlaying(p);
              tone = 'playing';
            } else if (preview) {
              sub = preview;
              tone = 'muted';
            } else {
              sub = p ? 'в сети' : 'не в сети';
              tone = p ? 'playing' : 'muted';
            }
            const when = missed ? shortWhen(missed.at) : lastMsg ? shortWhen(lastMsg.at) : '';
            const active = S.activeChat === f.id;
            const canJoin = Boolean(joinTarget(p));
            return (
              <li key={f.id}>
                <button
                  className={`tg-chat${active ? ' active' : ''}`}
                  onClick={() => {
                    onGroup(null);
                    S.setActiveChat(active ? null : f.id);
                    if (missed) void V.dismissMissed(f.otherUid);
                  }}
                >
                  <Avatar uid={f.otherUid} name={f.name} size={52} online={Boolean(p)} />
                  <span className="grow tg-chat-text">
                    <span className="tg-chat-top">
                      <OwnerName uid={f.otherUid} name={f.name} />
                      <small className={missed ? 'tg-missed' : 'muted'}>{when}</small>
                    </span>
                    <span className="tg-chat-bottom">
                      <small className={`tg-sub ${tone}`}>
                        {missed && <PhoneMissed size={12} />} {sub}
                      </small>
                      {unread && <i className="tg-unread" aria-label="Новое сообщение" />}
                    </span>
                  </span>
                </button>
                {canJoin && (
                  <button
                    className="tg-join-mini"
                    title="Присоединиться к игре друга"
                    onClick={() => setJoin(f)}
                  >
                    Зайти
                  </button>
                )}
              </li>
            );
          })}
        </ul>
        {friends.length === 0 && (
          <p className="muted small tg-none">
            {S.friends.some((f) => f.state === 'friend')
              ? 'Никого не нашли.'
              : 'Пока никого. Нажмите значок «+» сверху и добавьте друга по нику.'}
          </p>
        )}

        {outgoing.length > 0 && <h4 className="tg-label">Ваши заявки</h4>}
        {outgoing.map((f) => (
          <div key={f.id} className="tg-request">
            <Avatar uid={f.otherUid} name={f.name} size={44} />
            <span className="grow">
              <OwnerName uid={f.otherUid} name={f.name} />
              <small className="muted">ожидает ответа</small>
            </span>
            <button
              className="icon-btn danger"
              title="Отозвать заявку"
              onClick={() => void run(() => S.remove(f))}
            >
              <X size={16} />
            </button>
          </div>
        ))}
      </div>
    </aside>
  );
}

export function Friends(): JSX.Element {
  const S = useSocial();
  const { setActiveChat } = S;
  // уходя со страницы, чат закрываем: новые сообщения снова приходят уведомлением
  useEffect(() => () => setActiveChat(null), [setActiveChat]);
  const [group, setGroup] = useState<string | null>(null);
  const openGroup = (id: string | null): void => {
    if (id) setActiveChat(null);
    setGroup(id);
  };
  const chatFriend = S.friends.find((f) => f.id === S.activeChat && f.state === 'friend');

  if (S.status !== 'ready') {
    return (
      <div className="page">
        <h1>Чаты</h1>
        {S.error && <p className="error-text">{S.error}</p>}
        {S.status === 'loading' && <p className="muted">Подключение…</p>}
        {S.status === 'signedOut' && <SignIn />}
        {S.status === 'needName' && <ChooseName />}
      </div>
    );
  }
  return (
    <div className="page tg-page">
      {S.error && <p className="error-text">{S.error}</p>}
      <div className="tg-layout">
        <Side group={group} onGroup={openGroup} />
        <section className="tg-main">
          {group ? (
            <Groups key={group} start={group} />
          ) : chatFriend ? (
            <ChatPanel friend={chatFriend} />
          ) : (
            <div className="tg-placeholder">
              <Users size={44} />
              <b>Выберите, кому написать</b>
              <small className="muted">
                Здесь переписка, звонки и вход в игру друга: на сервер или в мир по сети.
              </small>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
