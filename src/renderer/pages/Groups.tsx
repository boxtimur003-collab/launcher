import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { Crown, Hash, LogOut, Mail, Plus, Send, Trash2, UserPlus, Volume2, X } from 'lucide-react';
import { useLauncher } from '../store';
import { useSocial } from '../social/SocialProvider';
import { useGroups } from '../social/GroupsProvider';
import { useVoice } from '../social/VoiceProvider';
import { socialError } from '../social/errors';
import { MAX_MESSAGE, type Channel, type Group, type GroupMessage } from '../social/model';

type View = 'group' | 'create' | 'invites' | 'invite';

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

const time = (ms: number): string =>
  new Date(ms).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });

function GroupChat({ group, channel }: { group: Group; channel: Channel }): JSX.Element {
  const S = useSocial();
  const G = useGroups();
  const [busy, run] = useRun();
  const [text, setText] = useState('');
  const listRef = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  const names = new Map(group.members.map((m) => [m.uid, m.name]));

  useLayoutEffect(() => {
    stick.current = true;
  }, [channel.id]);
  useLayoutEffect(() => {
    const el = listRef.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  }, [G.chat, channel.id]);

  const submit = (): void => {
    const value = text;
    if (!value.trim() || busy) return;
    stick.current = true;
    void run(async () => {
      await G.send(group.id, channel.id, value);
      setText('');
    });
  };
  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>): void => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      submit();
    }
  };

  let prev = '';
  return (
    <section className="chat card g-chat" aria-label={`Канал ${channel.name}`}>
      <header className="chat-head">
        <Hash size={16} />
        <b className="grow">{channel.name}</b>
      </header>
      <div
        className="chat-list"
        ref={listRef}
        onScroll={(e) => {
          const el = e.currentTarget;
          stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
        }}
      >
        {G.chat.length === 0 && (
          <p className="muted chat-empty">Здесь пока тихо. Напишите первым.</p>
        )}
        {G.chat.map((m: GroupMessage) => {
          const mine = m.from === S.uid;
          const showName = !mine && prev !== m.from;
          prev = m.from;
          return (
            <div key={m.id} className="chat-row">
              {showName && <small className="g-author">{names.get(m.from) ?? '?'}</small>}
              <div className={`bubble${mine ? ' mine' : ''}`}>
                <span className="bubble-text">{m.text}</span>
                <small className="bubble-meta">
                  {m.at ? time(m.at) : ''}
                  {mine && (
                    <button
                      className="bubble-del"
                      title="Удалить сообщение"
                      onClick={() =>
                        void G.deleteMessage(group.id, channel.id, m.id).catch(() => undefined)
                      }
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
          placeholder={`Написать в #${channel.name}`}
          maxLength={MAX_MESSAGE}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={onKey}
        />
        <button
          className="btn primary"
          disabled={busy || !text.trim()}
          onClick={submit}
          title="Отправить"
        >
          <Send size={16} />
        </button>
      </div>
    </section>
  );
}

function VoicePanel({ group, channel }: { group: Group; channel: Channel }): JSX.Element {
  const V = useVoice();
  const S = useSocial();
  const here = V.room?.gid === group.id && V.room.cid === channel.id;
  const occupants = group.voice[channel.id] ?? [];
  const join = (): void =>
    void V.join({ gid: group.id, cid: channel.id, label: `${group.name} · ${channel.name}` });

  const tiles = here
    ? [
        {
          uid: S.uid ?? '',
          name: `${S.name} (вы)`,
          speaking: V.state?.selfSpeaking ?? false,
          note: V.state?.muted || V.state?.deafened ? 'микрофон выключен' : '',
        },
        ...(V.state?.peers ?? []).map((p) => ({
          uid: p.uid,
          name: p.name,
          speaking: p.speaking,
          note: p.state === 'connecting' ? 'соединение…' : p.state === 'failed' ? 'нет связи' : '',
        })),
      ]
    : occupants.map((o) => ({ uid: o.uid, name: o.name, speaking: false, note: '' }));

  return (
    <section className="card g-voice">
      <header className="chat-head">
        <Volume2 size={16} />
        <b className="grow">{channel.name}</b>
      </header>
      <div className="g-voice-body">
        {tiles.length === 0 && <p className="muted">В канале пока никого.</p>}
        <div className="tiles">
          {tiles.map((t) => (
            <div key={t.uid} className={`tile${t.speaking ? ' speaking' : ''}`}>
              <span className="avatar">{t.name[0]?.toUpperCase()}</span>
              <b>{t.name}</b>
              {t.note && <small className="muted">{t.note}</small>}
            </div>
          ))}
        </div>
        {here && V.state?.micError && <p className="error-text">{V.state.micError}</p>}
        {here && V.state?.peers.some((p) => p.state === 'failed') && (
          <p className="muted small">
            «Нет связи» бывает, если роутер или провайдер не пускает прямое соединение. Для таких
            случаев позже нужен TURN-сервер.
          </p>
        )}
        {!here && (
          <button className="btn primary" disabled={V.joining} onClick={join}>
            Подключиться
          </button>
        )}
        {here && (
          <p className="muted small">
            Микрофон, наушники и выход — слева внизу, они работают на любой странице.
          </p>
        )}
      </div>
    </section>
  );
}

function InvitePanel({ group, onBack }: { group: Group; onBack: () => void }): JSX.Element {
  const S = useSocial();
  const G = useGroups();
  const [busy, run] = useRun();
  const [sent, setSent] = useState<Set<string>>(new Set());
  const candidates = S.friends.filter(
    (f) => f.state === 'friend' && !group.members.some((m) => m.uid === f.otherUid),
  );
  return (
    <section className="card stack">
      <div className="row">
        <h3 className="grow">Пригласить в «{group.name}»</h3>
        <button className="icon-btn" onClick={onBack} title="Назад">
          <X size={16} />
        </button>
      </div>
      {candidates.length === 0 && <p className="muted">Некого звать: все друзья уже в группе.</p>}
      <ul className="list">
        {candidates.map((f) => (
          <li key={f.id}>
            <span className="grow">{f.name}</span>
            <button
              className="btn"
              disabled={busy || sent.has(f.otherUid)}
              onClick={() =>
                void run(async () => {
                  await G.invite(group.id, f);
                  setSent((p) => new Set(p).add(f.otherUid));
                })
              }
            >
              {sent.has(f.otherUid) ? 'Отправлено' : 'Позвать'}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function Groups(): JSX.Element {
  const L = useLauncher();
  const S = useSocial();
  const G = useGroups();
  const V = useVoice();
  const [busy, run] = useRun();
  const [view, setView] = useState<View>('group');
  const [gid, setGid] = useState<string | null>(null);
  const [cid, setCid] = useState<string | null>(null);
  const [newName, setNewName] = useState('');
  const [adding, setAdding] = useState<Channel['type'] | null>(null);
  const [chName, setChName] = useState('');
  const [confirm, setConfirm] = useState('');
  const { setOpen } = G;

  const group = G.groups.find((g) => g.id === gid) ?? null;
  const channel = group?.channels.find((c) => c.id === cid) ?? null;
  const isOwner = group?.owner === S.uid;

  // уходя со страницы, закрываем чат: новые сообщения снова приходят уведомлением
  useEffect(() => () => setOpen(null), [setOpen]);

  // у выбранной группы открываем первый текстовый канал; удалённую группу забываем
  useEffect(() => {
    if (!group) {
      if (gid && G.groups.length) setGid(null);
      return;
    }
    if (!channel)
      setCid(group.channels.find((c) => c.type === 'text')?.id ?? group.channels[0]?.id ?? null);
  }, [group, channel, gid, G.groups.length]);

  // открытый текстовый канал сообщаем провайдеру
  useEffect(() => {
    if (view === 'group' && group && channel?.type === 'text')
      setOpen({ gid: group.id, cid: channel.id });
    else setOpen(null);
  }, [view, group, channel, setOpen]);

  if (S.status !== 'ready') {
    return (
      <div className="page">
        <h1>Группы</h1>
        <p className="muted">Группы работают через аккаунт. Войдите в разделе «Друзья».</p>
        <div>
          <button className="btn primary" onClick={() => L.setPage('friends')}>
            Открыть «Друзья»
          </button>
        </div>
      </div>
    );
  }

  const pick = (g: Group): void => {
    setGid(g.id);
    setCid(null);
    setView('group');
    setConfirm('');
    setAdding(null);
  };

  const unreadIn = (g: Group): boolean => g.channels.some((c) => G.unread.has(`${g.id}/${c.id}`));

  const openChannel = (c: Channel): void => {
    if (!group) return;
    setCid(c.id);
    setView('group');
    if (c.type === 'voice' && !(V.room?.gid === group.id && V.room.cid === c.id)) {
      void V.join({ gid: group.id, cid: c.id, label: `${group.name} · ${c.name}` });
    }
  };

  const renderChannel = (c: Channel): JSX.Element => {
    const occupants = group!.voice[c.id] ?? [];
    const inRoom = V.room?.gid === group!.id && V.room.cid === c.id;
    return (
      <li key={c.id}>
        <div className={`g-ch${channel?.id === c.id && view === 'group' ? ' active' : ''}`}>
          <button className="g-ch-btn" onClick={() => openChannel(c)}>
            {c.type === 'text' ? <Hash size={15} /> : <Volume2 size={15} />}
            <span className="grow">{c.name}</span>
            {G.unread.has(`${group!.id}/${c.id}`) && <i className="chat-dot static" />}
          </button>
          {isOwner &&
            (confirm === c.id ? (
              <button
                className="btn danger"
                onClick={() =>
                  void run(() => G.removeChannel(group!.id, c.id)).then(() => setConfirm(''))
                }
              >
                Точно?
              </button>
            ) : (
              <button
                className="icon-btn danger g-ch-del"
                title="Удалить канал"
                onClick={() => setConfirm(c.id)}
              >
                <Trash2 size={13} />
              </button>
            ))}
        </div>
        {c.type === 'voice' && occupants.length > 0 && (
          <ul className="g-occ">
            {occupants.map((o) => {
              const speaking =
                inRoom &&
                (o.uid === S.uid
                  ? V.state?.selfSpeaking
                  : V.state?.peers.find((p) => p.uid === o.uid)?.speaking);
              return (
                <li key={o.uid} className={speaking ? 'speaking' : ''}>
                  <span className="avatar sm">{o.name[0]?.toUpperCase()}</span>
                  {o.name}
                </li>
              );
            })}
          </ul>
        )}
      </li>
    );
  };

  const section = (type: Channel['type'], title: string): JSX.Element => (
    <div className="g-section">
      <div className="g-section-head">
        <small>{title}</small>
        {isOwner && (
          <button
            className="icon-btn"
            title="Добавить канал"
            onClick={() => setAdding(adding === type ? null : type)}
          >
            <Plus size={14} />
          </button>
        )}
      </div>
      <ul className="g-list">
        {group!.channels.filter((c) => c.type === type).map(renderChannel)}
      </ul>
      {adding === type && (
        <form
          className="row"
          onSubmit={(e) => {
            e.preventDefault();
            void run(async () => {
              await G.addChannel(group!.id, chName, type);
              setChName('');
              setAdding(null);
            });
          }}
        >
          <input
            className="grow"
            autoFocus
            maxLength={24}
            placeholder="Название"
            value={chName}
            onChange={(e) => setChName(e.target.value)}
          />
          <button className="btn primary" disabled={busy || !chName.trim()}>
            OK
          </button>
        </form>
      )}
    </div>
  );

  let main: JSX.Element;
  if (
    view === 'create' ||
    (!group && view === 'group' && G.groups.length === 0 && G.invites.length === 0)
  ) {
    main = (
      <form
        className="card auth-card stack"
        onSubmit={(e) => {
          e.preventDefault();
          void run(async () => {
            const id = await G.createGroup(newName);
            setNewName('');
            setGid(id);
            setCid(null);
            setView('group');
          });
        }}
      >
        <h2>Новая группа</h2>
        <p className="muted small">
          В ней сразу будут текстовый и голосовой каналы. Потом позовёте друзей.
        </p>
        <input
          autoFocus
          maxLength={32}
          placeholder="Название"
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
        />
        <button className="btn primary" type="submit" disabled={busy || !newName.trim()}>
          Создать
        </button>
      </form>
    );
  } else if (view === 'invites') {
    main = (
      <section className="card stack">
        <h2>Приглашения</h2>
        {G.invites.length === 0 && <p className="muted">Приглашений нет.</p>}
        <ul className="list">
          {G.invites.map((i) => (
            <li key={i.gid}>
              <span className="grow">
                <b>{i.name}</b> <small className="muted">от {i.fromName}</small>
              </span>
              <button
                className="btn primary"
                disabled={busy}
                onClick={() =>
                  void run(async () => {
                    await G.accept(i);
                    setGid(i.gid);
                    setCid(null);
                    setView('group');
                  })
                }
              >
                Принять
              </button>
              <button
                className="icon-btn danger"
                title="Отклонить"
                onClick={() => void run(() => G.decline(i))}
              >
                <X size={15} />
              </button>
            </li>
          ))}
        </ul>
      </section>
    );
  } else if (!group) {
    main = <p className="muted">Выберите группу слева или создайте новую.</p>;
  } else if (view === 'invite') {
    main = <InvitePanel group={group} onBack={() => setView('group')} />;
  } else if (!channel) {
    main = <p className="muted">В группе пока нет каналов.</p>;
  } else if (channel.type === 'text') {
    main = <GroupChat group={group} channel={channel} />;
  } else {
    main = <VoicePanel group={group} channel={channel} />;
  }

  return (
    <div className="page groups-page">
      <div className="groups">
        <nav className="g-rail" aria-label="Группы">
          <button
            className={`g-ico${view === 'invites' ? ' active' : ''}`}
            title="Приглашения"
            onClick={() => setView('invites')}
          >
            <Mail size={20} />
            {G.invites.length > 0 && <i className="nav-badge g-badge">{G.invites.length}</i>}
          </button>
          {G.groups.map((g) => (
            <button
              key={g.id}
              className={`g-ico${g.id === gid && view !== 'create' && view !== 'invites' ? ' active' : ''}`}
              title={g.name}
              onClick={() => pick(g)}
            >
              {g.name[0]?.toUpperCase()}
              {unreadIn(g) && <i className="chat-dot" />}
            </button>
          ))}
          <button
            className={`g-ico add${view === 'create' ? ' active' : ''}`}
            title="Создать группу"
            onClick={() => setView('create')}
          >
            <Plus size={20} />
          </button>
        </nav>

        <aside className="g-side card">
          {group ? (
            <>
              <header className="g-side-head">
                <b className="grow">{group.name}</b>
                <button
                  className="icon-btn"
                  title="Пригласить друзей"
                  onClick={() => setView('invite')}
                >
                  <UserPlus size={16} />
                </button>
                {isOwner ? (
                  confirm === 'group' ? (
                    <button
                      className="btn danger"
                      onClick={() =>
                        void run(() => G.deleteGroup(group.id)).then(() => setConfirm(''))
                      }
                    >
                      Удалить?
                    </button>
                  ) : (
                    <button
                      className="icon-btn danger"
                      title="Удалить группу"
                      onClick={() => setConfirm('group')}
                    >
                      <Trash2 size={16} />
                    </button>
                  )
                ) : confirm === 'group' ? (
                  <button
                    className="btn danger"
                    onClick={() =>
                      void run(async () => {
                        if (V.room?.gid === group.id) await V.leave();
                        await G.leave(group.id);
                        setGid(null);
                        setConfirm('');
                      })
                    }
                  >
                    Выйти?
                  </button>
                ) : (
                  <button
                    className="icon-btn danger"
                    title="Выйти из группы"
                    onClick={() => setConfirm('group')}
                  >
                    <LogOut size={16} />
                  </button>
                )}
              </header>
              {section('text', 'Текстовые каналы')}
              {section('voice', 'Голосовые каналы')}
              <div className="g-section">
                <div className="g-section-head">
                  <small>Участники — {group.members.length}</small>
                </div>
                <ul className="g-list">
                  {group.members.map((m) => (
                    <li key={m.uid} className="g-member">
                      <span className="avatar sm">{m.name[0]?.toUpperCase()}</span>
                      <span className="grow">{m.name}</span>
                      {m.uid === group.owner && <Crown size={13} className="muted" />}
                      {isOwner && m.uid !== S.uid && (
                        <button
                          className="icon-btn danger g-ch-del"
                          title="Исключить"
                          onClick={() => void run(() => G.kick(group.id, m.uid))}
                        >
                          <X size={13} />
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            </>
          ) : (
            <p className="muted small">Группы — это общие чаты и голосовые каналы для друзей.</p>
          )}
        </aside>

        <div className="g-main">{main}</div>
      </div>
    </div>
  );
}
