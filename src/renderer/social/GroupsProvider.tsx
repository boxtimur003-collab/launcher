import { conversationVisible } from '../../shared/contextMenu';
/** Группы: участники, каналы, сообщения, приглашения. Всё лежит в Realtime Database. */
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  limitToLast,
  onValue,
  push,
  query,
  ref,
  remove,
  serverTimestamp,
  set,
  update,
} from 'firebase/database';
import { rtdb } from './firebase';
import { useSocial } from './SocialProvider';
import { playPing } from './ringtone';
import { useLauncher } from '../store';
import {
  ADMIN_PERMS,
  DEFAULT_GROUP_SETTINGS,
  MAX_ADMIN_TITLE,
  can,
  canInvite,
  canKick,
  cleanMessage,
  cleanName,
  parseAdmins,
  parseChannels,
  parseMembers,
  parseMessages,
  parseSettings,
  parseVoice,
  type AdminPerm,
  type Channel,
  type Friendship,
  type Group,
  type GroupMessage,
  type GroupSettings,
  type Invite,
} from './model';

export interface OpenChannel {
  gid: string;
  cid: string;
}

interface Groups {
  groups: Group[];
  invites: Invite[];
  /** Открытый текстовый канал и его сообщения. */
  open: OpenChannel | null;
  setOpen(c: OpenChannel | null): void;
  chat: GroupMessage[];
  /** Ключи `gid/cid` каналов с непрочитанным. */
  unread: Set<string>;
  /** Последнее сообщение каждого текстового канала (ключ `gid/cid`). */
  last: Record<string, { id: string; from: string; text: string }>;
  createGroup(name: string): Promise<string>;
  invite(gid: string, friend: Friendship): Promise<void>;
  accept(inv: Invite): Promise<void>;
  decline(inv: Invite): Promise<void>;
  leave(gid: string): Promise<void>;
  kick(gid: string, uid: string): Promise<void>;
  rename(gid: string, name: string): Promise<void>;
  setIcon(gid: string, icon: string | null): Promise<void>;
  /** Назначить администратора или изменить его права и должность. */
  setAdmin(
    gid: string,
    uid: string,
    perms: Record<AdminPerm, boolean>,
    title: string,
  ): Promise<void>;
  removeAdmin(gid: string, uid: string): Promise<void>;
  setSettings(gid: string, patch: Partial<GroupSettings>): Promise<void>;
  deleteGroup(gid: string): Promise<void>;
  addChannel(gid: string, name: string, type: Channel['type']): Promise<void>;
  removeChannel(gid: string, cid: string): Promise<void>;
  send(gid: string, cid: string, text: string, reply?: GroupMessage['reply']): Promise<void>;
  editMessage(gid: string, cid: string, id: string, text: string): Promise<void>;
  /** Та же реакция второй раз снимает её. */
  react(gid: string, cid: string, m: GroupMessage, emoji: string): Promise<void>;
  deleteMessage(gid: string, cid: string, id: string): Promise<void>;
}

const Ctx = createContext<Groups | null>(null);

export function useGroups(): Groups {
  const v = useContext(Ctx);
  if (!v) throw new Error('useGroups вне GroupsProvider');
  return v;
}

interface Parts {
  icon?: string;
  name?: string;
  owner?: string;
  admins?: Group['admins'];
  settings?: GroupSettings;
  channels?: Channel[];
  members?: Group['members'];
  voice?: Group['voice'];
}

interface LastMsg {
  id: string;
  from: string;
  text: string;
}

function loadRead(uid: string): Record<string, string> {
  try {
    return JSON.parse(localStorage.getItem(`timor.groupRead.${uid}`) ?? '{}') as Record<
      string,
      string
    >;
  } catch {
    return {};
  }
}

const EMPTY_GROUP_CHAT:GroupMessage[]=[];
export function GroupsProvider({ children }: { children: ReactNode }): JSX.Element {
  const L = useLauncher();
  const S = useSocial();
  const uid = S.status === 'ready' ? S.uid : null;
  const myName = S.name;

  const [ids, setIds] = useState<string[]>([]);
  const [parts, setParts] = useState<Record<string, Parts>>({});
  const [invites, setInvites] = useState<Invite[]>([]);
  const [open, setOpen] = useState<OpenChannel | null>(null);
  const [channelState,setChannelState]=useState<{key:string;chat:GroupMessage[]}>({key:'',chat:EMPTY_GROUP_CHAT});
  const channelKey=uid&&open?uid+'/'+open.gid+'/'+open.cid:'';
  const chat=conversationVisible(channelState.key,channelKey)?channelState.chat:EMPTY_GROUP_CHAT;
  const [last, setLast] = useState<Record<string, LastMsg>>({});
  const [readKeys, setReadKeys] = useState<Record<string, string>>({});
  const openRef = useRef<OpenChannel | null>(null);
  openRef.current = open;
  const groupsRef = useRef<Group[]>([]);

  // мои группы и приглашения
  useEffect(() => {
    setIds([]);
    setParts({});
    setInvites([]);
    setOpen(null);
    setChannelState({key:'',chat:EMPTY_GROUP_CHAT});
    setLast({});
    setReadKeys(uid ? loadRead(uid) : {});
    if (!uid) return;
    const offs = [
      onValue(ref(rtdb, `userGroups/${uid}`), (s) =>
        setIds(Object.keys((s.val() as Record<string, unknown> | null) ?? {}).sort()),
      ),
      onValue(ref(rtdb, `invites/${uid}`), (s) => {
        const v = (s.val() as Record<string, Omit<Invite, 'gid'>> | null) ?? {};
        setInvites(Object.entries(v).map(([gid, i]) => ({ gid, ...i })));
      }),
    ];
    return () => offs.forEach((off) => off());
  }, [uid]);

  const idsKey = ids.join(',');
  useEffect(() => {
    if (!uid) return;
    const offs: (() => void)[] = [];
    const patch = (gid: string, p: Parts): void =>
      setParts((all) => ({ ...all, [gid]: { ...all[gid], ...p } }));
    for (const gid of idsKey ? idsKey.split(',') : []) {
      offs.push(
        onValue(
          ref(rtdb, `groups/${gid}`),
          (s) => {
            const v = s.val() as { name?: string; owner?: string; icon?: string } | null;
            if (v) patch(gid, { name: v.name, owner: v.owner, icon: v.icon });
          },
          // группу удалили или нас из неё убрали — стираем у себя ссылку
          (e) => {
            if ((e as { code?: string }).code === 'PERMISSION_DENIED') {
              void remove(ref(rtdb, `userGroups/${uid}/${gid}`)).catch(() => undefined);
            }
          },
        ),
        onValue(
          ref(rtdb, `groupAdmins/${gid}`),
          (s) => patch(gid, { admins: parseAdmins(s.val()) }),
          () => undefined,
        ),
        onValue(
          ref(rtdb, `groupSettings/${gid}`),
          (s) => patch(gid, { settings: parseSettings(s.val()) }),
          () => undefined,
        ),
        onValue(
          ref(rtdb, `channels/${gid}`),
          (s) => patch(gid, { channels: parseChannels(s.val()) }),
          () => undefined,
        ),
        onValue(
          ref(rtdb, `groupMembers/${gid}`),
          (s) => patch(gid, { members: parseMembers(s.val()) }),
          () => undefined,
        ),
        onValue(
          ref(rtdb, `voice/${gid}`),
          (s) => patch(gid, { voice: parseVoice(s.val()) }),
          () => undefined,
        ),
      );
    }
    return () => offs.forEach((off) => off());
  }, [uid, idsKey]);

  const groups = useMemo<Group[]>(
    () =>
      ids
        .map((id) => ({ id, p: parts[id] }))
        .filter(({ p }) => p?.name !== undefined && p.owner !== undefined)
        .map(({ id, p }) => ({
          id,
          name: p!.name!,
          icon: p!.icon,
          owner: p!.owner!,
          admins: p!.admins ?? [],
          settings: p!.settings ?? DEFAULT_GROUP_SETTINGS,
          channels: p!.channels ?? [],
          members: p!.members ?? [],
          voice: p!.voice ?? {},
        })),
    [ids, parts],
  );
  groupsRef.current = groups;

  // выбранный канал исчез (удалили группу или канал)
  useEffect(() => {
    if (!open) return;
    const g = groups.find((x) => x.id === open.gid);
    if (groups.length && (!g || !g.channels.some((c) => c.id === open.cid))) {
      if (!g || g.channels.length) setOpen(null);
    }
  }, [groups, open]);

  // последнее сообщение в каждом текстовом канале: непрочитанное и уведомления
  const textKey = groups
    .flatMap((g) => g.channels.filter((c) => c.type === 'text').map((c) => `${g.id}/${c.id}`))
    .join(',');
  useEffect(() => {
    setLast({});
    if (!uid || !textKey) return;
    const offs = textKey.split(',').map((key) => {
      let first = true;
      return onValue(
        query(ref(rtdb, `messages/${key}`), limitToLast(1)),
        (s) => {
          const wasFirst = first;
          first = false;
          let m: LastMsg | null = null;
          s.forEach((c) => {
            const v = c.val() as { from: string; text: string };
            m = { id: c.key!, from: v.from, text: v.text };
          });
          if (!m) return;
          const msg: LastMsg = m;
          setLast((p) => ({ ...p, [key]: msg }));
          const o = openRef.current;
          const viewing = o && `${o.gid}/${o.cid}` === key && document.hasFocus();
          if (wasFirst || msg.from === uid || viewing) return;
          const [gid, cid] = key.split('/');
          const g = groupsRef.current.find((x) => x.id === gid);
          const who = g?.members.find((x) => x.uid === msg.from)?.name ?? '?';
          const ch = g?.channels.find((x) => x.id === cid)?.name ?? '';
          L.toast('info', `${g?.name ?? ''} #${ch} · ${who}: ${msg.text.slice(0, 80)}`);
          playPing();
          if (!document.hasFocus()) {
            void window.timor.window.attention().catch(() => undefined);
            try {
              new Notification(`${g?.name ?? ''} #${ch}`, {
                body: `${who}: ${msg.text.slice(0, 120)}`,
              });
            } catch {
              /* остаётся плашка */
            }
          }
        },
        () => undefined,
      );
    });
    return () => offs.forEach((off) => off());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uid, textKey]);

  // сообщения открытого канала
  const openKey = open ? `${open.gid}/${open.cid}` : '';
  useEffect(() => {
    setChannelState({key:'',chat:EMPTY_GROUP_CHAT});
    if (!uid || !openKey) return;
    const key=uid+'/'+openKey;let live=true;
    const off=onValue(query(ref(rtdb,`messages/${openKey}`),limitToLast(100)),s=>{if(live)setChannelState({key,chat:parseMessages(s.val())})},()=>undefined);
    return()=>{live=false;off()};
  }, [uid, openKey]);

  // открытый канал считается прочитанным
  const newest = chat.length ? chat[chat.length - 1]!.id : (last[openKey]?.id ?? '');
  useEffect(() => {
    if (!uid || !openKey || !newest) return;
    setReadKeys((p) => {
      if ((p[openKey] ?? '') >= newest) return p;
      const next = { ...p, [openKey]: newest };
      try {
        localStorage.setItem(`timor.groupRead.${uid}`, JSON.stringify(next));
      } catch {
        /* прочитанное забудется после перезапуска */
      }
      return next;
    });
  }, [uid, openKey, newest]);

  const unread = useMemo(
    () =>
      new Set(
        Object.entries(last)
          .filter(([key, m]) => key !== openKey && m.from !== uid && m.id > (readKeys[key] ?? ''))
          .map(([key]) => key),
      ),
    [last, readKeys, uid, openKey],
  );

  const value = useMemo<Groups>(() => {
    const need = (): string => {
      if (!uid) throw new Error('Нужно войти в аккаунт.');
      return uid;
    };
    const groupOf = (gid: string): Group => {
      const g = groupsRef.current.find((x) => x.id === gid);
      if (!g) throw new Error('Группа не найдена.');
      return g;
    };
    return {
      groups,
      invites,
      open,
      setOpen,
      chat,
      unread,
      last,
      async createGroup(raw) {
        const me = need();
        const name = cleanName(raw, 32);
        if (!name) throw new Error('Введите название группы.');
        const gid = push(ref(rtdb, 'groups')).key!;
        // по шагам: правила проверяют каждый шаг по уже записанному
        await set(ref(rtdb, `groups/${gid}`), { name, owner: me });
        await set(ref(rtdb, `groupMembers/${gid}/${me}`), { name: myName });
        await set(ref(rtdb, `userGroups/${me}/${gid}`), true);
        await set(push(ref(rtdb, `channels/${gid}`)), { name: 'общий', type: 'text' });
        await set(push(ref(rtdb, `channels/${gid}`)), { name: 'Голосовой', type: 'voice' });
        return gid;
      },
      async invite(gid, friend) {
        const me = need();
        const g = groupOf(gid);
        if (!canInvite(g, me))
          throw new Error('В этой группе приглашать могут только администраторы.');
        if (g.members.some((m) => m.uid === friend.otherUid)) throw new Error('Он уже в группе.');
        await set(ref(rtdb, `invites/${friend.otherUid}/${gid}`), {
          name: g.name,
          from: me,
          fromName: myName,
        });
      },
      async accept(inv) {
        const me = need();
        await set(ref(rtdb, `groupMembers/${inv.gid}/${me}`), { name: myName });
        await set(ref(rtdb, `userGroups/${me}/${inv.gid}`), true);
        await remove(ref(rtdb, `invites/${me}/${inv.gid}`));
      },
      async decline(inv) {
        await remove(ref(rtdb, `invites/${need()}/${inv.gid}`));
      },
      async leave(gid) {
        const me = need();
        // права администратора не должны остаться за тем, кто вышел
        await remove(ref(rtdb, `groupAdmins/${gid}/${me}`)).catch(() => undefined);
        await remove(ref(rtdb, `groupMembers/${gid}/${me}`));
        await remove(ref(rtdb, `userGroups/${me}/${gid}`));
      },
      async kick(gid, other) {
        const me = need();
        const g = groupOf(gid);
        if (!canKick(g, me, other)) throw new Error('Этого участника исключить нельзя.');
        // у исключаемого администратора (это может только владелец) сначала снимаем права
        if (g.admins.some((a) => a.uid === other)) {
          await remove(ref(rtdb, `groupAdmins/${gid}/${other}`));
        }
        await remove(ref(rtdb, `groupMembers/${gid}/${other}`));
        await remove(ref(rtdb, `userGroups/${other}/${gid}`));
      },
      async setIcon(gid, icon) {
        const me = need();
        if (!can(groupOf(gid), me, 'info')) throw new Error('Нет права менять значок группы.');
        await set(ref(rtdb, `groups/${gid}/icon`), icon);
      },
      async rename(gid, raw) {
        const me = need();
        const name = cleanName(raw, 32);
        if (!name) throw new Error('Введите название группы.');
        if (!can(groupOf(gid), me, 'info')) throw new Error('Нет права менять название группы.');
        await set(ref(rtdb, `groups/${gid}/name`), name);
      },
      async setAdmin(gid, uid2, perms, rawTitle) {
        const me = need();
        const g = groupOf(gid);
        if (g.owner !== me) throw new Error('Назначать администраторов может только владелец.');
        if (uid2 === g.owner) throw new Error('Владелец и так имеет все права.');
        const value: Record<string, boolean | string> = Object.fromEntries(
          ADMIN_PERMS.map((p) => [p, perms[p] === true]),
        );
        value['title'] = cleanName(rawTitle, MAX_ADMIN_TITLE);
        await set(ref(rtdb, `groupAdmins/${gid}/${uid2}`), value);
      },
      async removeAdmin(gid, uid2) {
        const me = need();
        if (groupOf(gid).owner !== me && uid2 !== me) {
          throw new Error('Снимать администраторов может только владелец.');
        }
        await remove(ref(rtdb, `groupAdmins/${gid}/${uid2}`));
      },
      async setSettings(gid, patch) {
        const me = need();
        const g = groupOf(gid);
        if (g.owner !== me) throw new Error('Менять настройки группы может только владелец.');
        await set(ref(rtdb, `groupSettings/${gid}`), { ...g.settings, ...patch });
      },
      async deleteGroup(gid) {
        const me = need();
        if(groupOf(gid).owner!==me)throw new Error('Удалить группу может только владелец.');
        for (const path of [
          'messages',
          'voice',
          'channels',
          'groupAdmins',
          'groupSettings',
          'groupMembers',
        ]) {
          await remove(ref(rtdb, `${path}/${gid}`));
        }
        await remove(ref(rtdb, `groups/${gid}`));
        await remove(ref(rtdb, `userGroups/${me}/${gid}`));
        setOpen(null);
      },
      async addChannel(gid, raw, type) {
        const name = cleanName(raw, 24);
        if (!name) throw new Error('Введите название канала.');
        await set(push(ref(rtdb, `channels/${gid}`)), { name, type });
      },
      async removeChannel(gid, cid) {
        await remove(ref(rtdb, `messages/${gid}/${cid}`));
        await remove(ref(rtdb, `channels/${gid}/${cid}`));
      },
      async send(gid, cid, raw, reply) {
        const me = need();
        const text = cleanMessage(raw);
        if (!text) return;
        await set(push(ref(rtdb, `messages/${gid}/${cid}`)), {
          from: me,
          text,
          at: serverTimestamp(),
          ...(reply ? { reply } : {}),
        });
      },
      async editMessage(gid, cid, id, raw) {
        need();
        const text = cleanMessage(raw);
        if (!text) return;
        const base = `messages/${gid}/${cid}/${id}`;
        await update(ref(rtdb), { [`${base}/text`]: text, [`${base}/edited`]: true });
      },
      async react(gid, cid, m, emoji) {
        const me = need();
        const mine = ref(rtdb, `messages/${gid}/${cid}/${m.id}/reactions/${me}`);
        if (m.reactions?.[me] === emoji) await remove(mine);
        else await set(mine, emoji);
      },
      async deleteMessage(gid, cid, id) {
        await remove(ref(rtdb, `messages/${gid}/${cid}/${id}`));
      },
    };
  }, [uid, myName, groups, invites, open, chat, unread, last]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
