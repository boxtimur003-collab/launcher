import { useEffect, useState } from 'react';
import {
  Crown,
  Hash,
  Info,
  LogOut,
  Mail,
  Plus,
  Search,
  Settings as Cog,
  Trash2,
  UserPlus,
  Volume2,
  X,
} from 'lucide-react';
import { useLauncher } from '../store';
import { useSocial } from '../social/SocialProvider';
import { useGroups } from '../social/GroupsProvider';
import { useVoice } from '../social/VoiceProvider';
import { socialError } from '../social/errors';
import {
  can,
  canInvite,
  canKick,
  isAdmin,
  plural,
  type Channel,
  type Group,
  type GroupMessage,
} from '../social/model';
import { GroupManage } from '../components/GroupManage';
import { Avatar, GroupTile } from '../components/Avatar';
import { ChatScroll } from '../components/ChatScroll';
import { ChatInput, MessageRow, dayLabel } from '../components/chatBits';
import { previewText } from '../components/media';
import { ForwardMessageDialog } from '../components/ForwardMessageDialog';

const members = (n: number): string => `${n} ${plural(n, ['участник', 'участника', 'участников'])}`;

type View = 'group' | 'create' | 'invites' | 'invite' | 'manage';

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

function GroupHead(props: { group: Group; channel: Channel; onInfo(): void }): JSX.Element {
  const Icon = props.channel.type === 'text' ? Hash : Volume2;
  return (
    <header className="chat-head">
      <GroupTile id={props.group.id} size={40} icon={props.group.icon} />
      <div className="grow chat-title">
        <b>{props.group.name}</b>
        <small className="muted">
          <Icon size={11} /> {props.channel.name} · {members(props.group.members.length)}
        </small>
      </div>
      <button className="icon-btn" title="О группе" onClick={props.onInfo}>
        <Info size={17} />
      </button>
    </header>
  );
}

function GroupChat(props: { group: Group; channel: Channel; onInfo(): void }): JSX.Element {
  const { group, channel } = props;
  const S = useSocial();
  const G = useGroups();
  const L = useLauncher();
  const names = new Map(group.members.map((m) => [m.uid, m.name]));

  const messages=G.open?.gid===group.id&&G.open.cid===channel.id?G.chat:[];
  const last=messages[messages.length-1];
  const writable=group.settings.membersSend||isAdmin(group,S.uid);
  const [forward,setForward]=useState<GroupMessage|null>(null);
  const [compose, setCompose] = useState<{ kind: 'reply' | 'edit'; msg: GroupMessage } | null>(null);
  const [fill, setFill] = useState({ text: '', n: 0 });
  useEffect(() => setCompose(null), [channel.id]);
  const who = (m: GroupMessage): string => (m.from === S.uid ? 'Вы' : (names.get(m.from) ?? '?'));

  const send = async (value: string): Promise<void> => {
    const c = compose;
    setCompose(null);
    try {
      if (c?.kind === 'edit') {
        if (value.trim() !== c.msg.text) await G.editMessage(group.id, channel.id, c.msg.id, value);
        return;
      }
      await G.send(
        group.id,
        channel.id,
        value,
        c ? { id: c.msg.id, name: who(c.msg), text: previewText(c.msg.text).slice(0, 200) } : undefined,
      );
    } catch (e) {
      L.toast('error', socialError(e));
      throw e;
    }
  };

  let prevDay = '';
  let prevFrom = '';
  return (
    <section className="chat card g-chat" aria-label={`Канал ${channel.name}`}>
      {forward&&<ForwardMessageDialog text={forward.text} close={()=>setForward(null)}/>}
      <GroupHead group={group} channel={channel} onInfo={props.onInfo} />
      <ChatScroll
        className="chat-list"
        chatKey={channel.id}
        newest={last?.id}
        mine={last?.from === S.uid}
      >
        {messages.length === 0 && (
          <p className="muted chat-empty">Здесь пока тихо. Напишите первым.</p>
        )}
        {messages.map((m: GroupMessage) => {
          const day = m.at ? dayLabel(m.at) : prevDay;
          const newDay = day !== prevDay;
          prevDay = day;
          const head = newDay || prevFrom !== m.from;
          prevFrom = m.from;
          return (
            <MessageRow
              key={m.id}
              mine={m.from === S.uid}
              uid={m.from}
              name={names.get(m.from) ?? '?'}
              text={m.text}
              at={m.at}
              pending={m.pending}
              head={head}
              day={newDay && day ? day : undefined}
              onDelete={
                m.from === S.uid || can(group, S.uid, 'delete')
                  ? () => G.deleteMessage(group.id, channel.id, m.id)
                  : undefined
              }
              id={m.id}
              me={S.uid ?? undefined}
              reply={m.reply}
              edited={m.edited}
              reactions={m.reactions}
              onForward={S.friends.some(f=>f.state==='friend')?()=>setForward(m):undefined}
              onReply={writable?()=>setCompose({ kind: 'reply', msg: m }):undefined}
              onEdit={
                writable && m.from === S.uid
                  ? () => {
                      setCompose({ kind: 'edit', msg: m });
                      setFill((f) => ({ text: m.text, n: f.n + 1 }));
                    }
                  : undefined
              }
              onReact={(e) =>
                void G.react(group.id, channel.id, m, e).catch((err) => L.toast('error', socialError(err)))
              }
              onJump={(id) => {
                const el = document.getElementById(`m-${id}`);
                el?.scrollIntoView({ block: 'center', behavior: 'smooth' });
                el?.classList.add('flash');
                window.setTimeout(() => el?.classList.remove('flash'), 1200);
              }}
            />
          );
        })}
      </ChatScroll>
      {group.settings.membersSend || isAdmin(group, S.uid) ? (
        <ChatInput
          key={channel.id}
          attachmentScope={{type:'group',groupId:group.id,channelId:channel.id}}
          placeholder={`Написать в #${channel.name}`}
          onSend={send}
          draftKey={`g-${channel.id}`}
          prefill={fill}
          banner={
            compose
              ? {
                  kind: compose.kind,
                  title: compose.kind === 'edit' ? 'Изменить сообщение' : `Ответ: ${who(compose.msg)}`,
                  text: previewText(compose.msg.text),
                }
              : undefined
          }
          onCancelBanner={() => {
            if (compose?.kind === 'edit') setFill((f) => ({ text: '', n: f.n + 1 }));
            setCompose(null);
          }}
        />
      ) : (
        <p className="muted small chat-locked">Писать в этой группе могут только администраторы.</p>
      )}
    </section>
  );
}

function VoicePanel(props: { group: Group; channel: Channel; onInfo(): void }): JSX.Element {
  const { group, channel } = props;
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
      <GroupHead group={group} channel={channel} onInfo={props.onInfo} />
      <div className="g-voice-body">
        {tiles.length === 0 && <p className="muted">В канале пока никого.</p>}
        <div className="vtiles">
          {tiles.map((t) => (
            <div key={t.uid} className={`vtile${t.speaking ? ' speaking' : ''}`}>
              <Avatar uid={t.uid} name={t.name} size={64} speaking={t.speaking} />
              <b>{t.name}</b>
              {t.note && <small className="muted">{t.note}</small>}
            </div>
          ))}
        </div>
        {here && V.state?.micError && <p className="error-text">{V.state.micError}</p>}
        {here &&
          V.state?.peers
            .filter((p) => p.state === 'failed')
            .slice(0, 1)
            .map((p) => (
              <p key={p.uid} className="error-text small">
                Нет связи с {p.name}. {p.note}
              </p>
            ))}
        {!here && (
          <button className="btn primary g-join" disabled={V.joining} onClick={join}>
            Подключиться
          </button>
        )}
        {here && (
          <p className="muted small">
            Микрофон, звук и выход — в панели звонка внизу, она видна на любой странице. Кнопка
            «Развернуть» открывает звонок на весь экран.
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
            <Avatar uid={f.otherUid} name={f.name} size={34} />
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

/** Открытая группа внутри общего списка чатов; start — id группы, 'create' или 'invites'. */
export function Groups({ start }: { start: string }): JSX.Element {
  const special = start === 'create' || start === 'invites';
  const L = useLauncher();
  const S = useSocial();
  const G = useGroups();
  const V = useVoice();
  const [busy, run] = useRun();
  const [view, setView] = useState<View>(special ? start : 'group');
  const [gid, setGid] = useState<string | null>(special ? null : start);
  const [cid, setCid] = useState<string | null>(null);
  const [newName, setNewName] = useState('');
  const [adding, setAdding] = useState<Channel['type'] | null>(null);
  const [chName, setChName] = useState('');
  const [confirm, setConfirm] = useState('');
  const [info, setInfo] = useState(() => window.innerWidth >= 1320);
  const [query, setQuery] = useState('');
  const { setOpen } = G;

  const group = G.groups.find((g) => g.id === gid) ?? null;
  const channel = group?.channels.find((c) => c.id === cid) ?? null;
  const isOwner = group?.owner === S.uid;
  const canChannels = group ? can(group, S.uid, 'channels') : false;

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

  /** Последнее сообщение в группе: «Алексей: привет». Номера сообщений растут со временем. */
  const groupPreview = (g: Group): string => {
    let best: { id: string; from: string; text: string } | null = null;
    for (const c of g.channels) {
      const m = G.last[`${g.id}/${c.id}`];
      if (m && (!best || m.id > best.id)) best = m;
    }
    if (!best) return '';
    const who =
      best.from === S.uid ? 'Вы' : (g.members.find((x) => x.uid === best!.from)?.name ?? '?');
    return `${who}: ${best.text}`;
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
            <span className={`grow${G.unread.has(`${group!.id}/${c.id}`) ? ' new-ch' : ''}`}>
              {c.name}
            </span>
            {G.unread.has(`${group!.id}/${c.id}`) && <i className="chat-dot static" />}
          </button>
          {canChannels &&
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
                  <Avatar uid={o.uid} name={o.name} size={22} speaking={Boolean(speaking)} />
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
        {canChannels && (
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
  } else if (view === 'manage') {
    main = <GroupManage group={group} onBack={() => setView('group')} />;
  } else if (!channel) {
    main = <p className="muted">В группе пока нет каналов.</p>;
  } else if (channel.type === 'text') {
    main = <GroupChat key={group.id+'/'+channel.id} group={group} channel={channel} onInfo={() => setInfo((v) => !v)} />;
  } else {
    main = <VoicePanel group={group} channel={channel} onInfo={() => setInfo((v) => !v)} />;
  }

  const shown = G.groups.filter((g) => g.name.toLowerCase().includes(query.trim().toLowerCase()));
  const showInfo = info && view === 'group' && group;

  const groupActions = (g: Group): JSX.Element =>
    isOwner ? (
      confirm === 'group' ? (
        <button
          className="btn danger"
          onClick={() => void run(() => G.deleteGroup(g.id)).then(() => setConfirm(''))}
        >
          Точно удалить?
        </button>
      ) : (
        <button className="g-act danger" onClick={() => setConfirm('group')}>
          <Trash2 size={16} /> Удалить группу
        </button>
      )
    ) : confirm === 'group' ? (
      <button
        className="btn danger"
        onClick={() =>
          void run(async () => {
            if (V.room?.gid === g.id) await V.leave();
            await G.leave(g.id);
            setGid(null);
            setConfirm('');
          })
        }
      >
        Точно выйти?
      </button>
    ) : (
      <button className="g-act danger" onClick={() => setConfirm('group')}>
        <LogOut size={16} /> Покинуть группу
      </button>
    );

  return (
    <div className="groups-page embedded">
      <div className={`groups${showInfo ? ' with-info' : ''}`}>
        <aside className="g-side card">
          <header className="g-side-head">
            <h2 className="grow">Группы</h2>
            <button
              className={`icon-btn g-mail${view === 'invites' ? ' active' : ''}`}
              title="Приглашения"
              onClick={() => setView('invites')}
            >
              <Mail size={18} />
              {G.invites.length > 0 && <i className="nav-badge g-badge">{G.invites.length}</i>}
            </button>
            <button
              className={`icon-btn plus${view === 'create' ? ' active' : ''}`}
              title="Создать группу"
              onClick={() => setView('create')}
            >
              <Plus size={18} />
            </button>
          </header>
          <label className="g-search">
            <Search size={15} />
            <input
              placeholder="Поиск по группам…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>
          <ul className="g-groups">
            {shown.map((g) => (
              <li key={g.id}>
                <button
                  className={`g-item${g.id === gid && view !== 'create' && view !== 'invites' ? ' active' : ''}`}
                  onClick={() => pick(g)}
                >
                  <span className="av-holder">
                    <GroupTile id={g.id} size={42} icon={g.icon} />
                    {unreadIn(g) && <i className="av-badge" aria-label="Новые сообщения" />}
                  </span>
                  <span className="g-item-text">
                    <b>{g.name}</b>
                    <small className={unreadIn(g) ? 'preview new' : 'muted'}>
                      {groupPreview(g) || members(g.members.length)}
                    </small>
                  </span>
                </button>
              </li>
            ))}
            {G.groups.length > 0 && shown.length === 0 && (
              <li className="muted small g-none">Ничего не найдено.</li>
            )}
            {G.groups.length === 0 && (
              <li className="muted small g-none">
                Группы — это общие чаты и голосовые каналы для друзей.
              </li>
            )}
          </ul>
          {group && (
            <div className="g-channels">
              {section('text', 'Текстовые каналы')}
              {section('voice', 'Голосовые каналы')}
            </div>
          )}
        </aside>

        <div className="g-main">{main}</div>

        {showInfo && (
          <aside className="g-info card">
            <header className="g-info-head">
              <h3 className="grow">О группе</h3>
              <button className="icon-btn" title="Скрыть" onClick={() => setInfo(false)}>
                <X size={16} />
              </button>
            </header>
            <div className="g-info-top">
              <GroupTile id={group.id} size={84} icon={group.icon} />
              <b className="g-info-name">{group.name}</b>
              <small className="muted">{members(group.members.length)}</small>
              <div className="g-faces">
                {group.members.slice(0, 6).map((m) => (
                  <Avatar key={m.uid} uid={m.uid} name={m.name} size={30} />
                ))}
                {group.members.length > 6 && (
                  <span className="g-more">+{group.members.length - 6}</span>
                )}
              </div>
            </div>
            {canInvite(group, S.uid) && (
              <button className="g-act" onClick={() => setView('invite')}>
                <UserPlus size={16} /> Пригласить друзей
              </button>
            )}
            {isAdmin(group, S.uid) && (
              <button className="g-act" onClick={() => setView('manage')}>
                <Cog size={16} /> Управление группой
              </button>
            )}
            <h4 className="g-info-sub">Участники</h4>
            <ul className="g-list g-people">
              {group.members.map((m) => {
                const adm = group.admins.find((a) => a.uid === m.uid);
                return (
                  <li key={m.uid} className="g-member">
                    <Avatar uid={m.uid} name={m.name} size={30} />
                    <span className="grow">{m.name}</span>
                    {m.uid === group.owner && <Crown size={13} className="tg-crown" />}
                    {adm && <small className="tg-role">{adm.title || 'админ'}</small>}
                    {canKick(group, S.uid, m.uid) && (
                      <button
                        className="icon-btn danger g-ch-del"
                        title="Исключить"
                        onClick={() => void run(() => G.kick(group.id, m.uid))}
                      >
                        <X size={13} />
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
            <div className="g-info-foot">{groupActions(group)}</div>
          </aside>
        )}
      </div>
    </div>
  );
}
