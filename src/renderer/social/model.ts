import type { PlayInfo } from '../../shared/activity';
import type { BuildManifest } from '../../shared/buildManifest';
import type { WorldChatInvite } from '../../shared/invite';

export interface Friendship {
  id: string;
  otherUid: string;
  name: string;
  state: 'friend' | 'incoming' | 'outgoing';
}

export interface Presence extends PlayInfo {
  state: 'online' | 'playing';
  game?: string;
}

/** Пропущенный звонок: кто и когда. Хранится до тех пор, пока его не уберёт получатель. */
export interface MissedCall {
  from: string;
  name: string;
  at: number;
}

export function parseMissed(val: Record<string, unknown> | null | undefined): MissedCall[] {
  return Object.entries(val ?? {})
    .map(([from, v]) => {
      const m = v as { name?: unknown; at?: unknown };
      return { from, name: String(m.name ?? '?'), at: Number(m.at ?? 0) };
    })
    .sort((a, b) => b.at - a.at);
}

export function friendshipId(a: string, b: string): string {
  return a < b ? `${a}_${b}` : `${b}_${a}`;
}

export function toFriendship(
  id: string,
  data: { users: string[]; from: string; status: string; names: Record<string, string> },
  me: string,
): Friendship {
  const otherUid = data.users.find((u) => u !== me) ?? me;
  return {
    id,
    otherUid,
    name: data.names[otherUid] ?? '?',
    state: data.status === 'accepted' ? 'friend' : data.from === me ? 'outgoing' : 'incoming',
  };
}

export const MAX_MESSAGE = 1000;

export interface ChatMessage {
  id: string;
  from: string;
  text: string;
  /** время сервера, мс; у ещё не отправленного сообщения — оценка по часам компьютера */
  at: number;
  pending: boolean;
  build?: BuildManifest;
  worldInvite?: WorldChatInvite;
  /** Ответ на сообщение: цитата. */
  reply?: { id: string; name: string; text: string };
  edited?: boolean;
  /** uid -> эмодзи */
  reactions?: Record<string, string>;
}

/** Текст для отправки: без пробелов по краям, не длиннее лимита. Пустая строка — отправлять нечего. */
export function cleanMessage(raw: string): string {
  return raw.trim().slice(0, MAX_MESSAGE);
}

/** Есть ли непрочитанное: последнее сообщение от друга и новее, чем прочитано. */
export function isUnread(last: ChatMessage | undefined, me: string, readAt: number): boolean {
  return Boolean(last) && last!.from !== me && last!.at > readAt;
}

/** Сообщения по времени, при равном времени — по id, чтобы порядок не прыгал. */
export function sortMessages(list: ChatMessage[]): ChatMessage[] {
  return [...list].sort((a, b) => a.at - b.at || a.id.localeCompare(b.id));
}

// ---------- группы и голос ----------

export interface Channel {
  id: string;
  name: string;
  type: 'text' | 'voice';
}
export interface GroupMember {
  uid: string;
  name: string;
}
export interface VoiceMember {
  uid: string;
  name: string;
  at: number;
}
/** Права администратора, как в Telegram: что именно ему разрешено. */
export const ADMIN_PERMS = ['info', 'channels', 'delete', 'kick', 'invite'] as const;
export type AdminPerm = (typeof ADMIN_PERMS)[number];
export const ADMIN_PERM_LABEL: Record<AdminPerm, { title: string; hint: string }> = {
  info: { title: 'Изменение профиля группы', hint: 'Название группы' },
  channels: { title: 'Управление каналами', hint: 'Создавать и удалять каналы' },
  delete: { title: 'Удаление сообщений', hint: 'Чужих сообщений в каналах' },
  kick: { title: 'Исключение участников', hint: 'Кроме владельца и других администраторов' },
  invite: { title: 'Приглашение участников', hint: 'Звать друзей в группу' },
};
export const MAX_ADMIN_TITLE = 16;

export interface Admin {
  uid: string;
  title: string;
  perms: Record<AdminPerm, boolean>;
}

/** Что рядовые участники могут делать в группе (задаёт владелец). */
export interface GroupSettings {
  membersInvite: boolean;
  membersSend: boolean;
}
export const DEFAULT_GROUP_SETTINGS: GroupSettings = { membersInvite: true, membersSend: true };

export interface Group {
  id: string;
  icon?: string;
  name: string;
  owner: string;
  admins: Admin[];
  settings: GroupSettings;
  channels: Channel[];
  members: GroupMember[];
  /** кто сейчас в голосовых каналах: ID канала → участники */
  voice: Record<string, VoiceMember[]>;
}
export interface Invite {
  gid: string;
  name: string;
  from: string;
  fromName: string;
}
export interface GroupMessage {
  id: string;
  from: string;
  text: string;
  at: number;
  pending: boolean;
  reply?: { id: string; name: string; text: string };
  edited?: boolean;
  reactions?: Record<string, string>;
}

/** Название группы или канала: лишние пробелы убираем, длину ограничиваем. */
export function cleanName(raw: string, max: number): string {
  return raw.trim().replace(/\s+/g, ' ').slice(0, max);
}

/** В паре двух участников комнаты предложение (offer) отправляет тот, кто вошёл позже. */
export function isInitiator(myAt: number, me: string, otherAt: number, other: string): boolean {
  return myAt !== otherAt ? myAt > otherAt : me > other;
}

type Raw = Record<string, unknown> | null | undefined;

export function parseChannels(val: Raw): Channel[] {
  return Object.entries(val ?? {})
    .map(([id, v]) => {
      const c = v as { name?: unknown; type?: unknown };
      return { id, name: String(c.name ?? ''), type: c.type };
    })
    .filter((c): c is Channel => (c.type === 'text' || c.type === 'voice') && c.name !== '')
    .sort((a, b) => a.id.localeCompare(b.id));
}

export function parseAdmins(val: Raw): Admin[] {
  return Object.entries(val ?? {})
    .map(([uid, v]) => {
      const a = (v ?? {}) as Record<string, unknown>;
      const perms = Object.fromEntries(ADMIN_PERMS.map((p) => [p, a[p] === true])) as Record<
        AdminPerm,
        boolean
      >;
      return { uid, title: String(a['title'] ?? ''), perms };
    })
    .sort((a, b) => a.uid.localeCompare(b.uid));
}

export function parseSettings(val: Raw): GroupSettings {
  const v = (val ?? {}) as Record<string, unknown>;
  return {
    membersInvite: v['membersInvite'] !== false,
    membersSend: v['membersSend'] !== false,
  };
}

/** Владелец может всё; администратор — то, что ему включили. */
export function can(
  g: Pick<Group, 'owner' | 'admins'>,
  uid: string | null,
  perm: AdminPerm,
): boolean {
  if (!uid) return false;
  if (g.owner === uid) return true;
  return g.admins.find((a) => a.uid === uid)?.perms[perm] === true;
}

export function isAdmin(g: Pick<Group, 'owner' | 'admins'>, uid: string | null): boolean {
  return Boolean(uid) && (g.owner === uid || g.admins.some((a) => a.uid === uid));
}

/** Приглашать может владелец, администратор с таким правом, а при включённой настройке — любой участник. */
export function canInvite(g: Group, uid: string | null): boolean {
  return can(g, uid, 'invite') || (g.settings.membersInvite && Boolean(uid));
}

/** Исключить можно рядового участника; владельца и администраторов — только владелец. */
export function canKick(g: Group, uid: string | null, target: string): boolean {
  if (!uid || target === uid || target === g.owner) return false;
  if (g.owner === uid) return true;
  return can(g, uid, 'kick') && !g.admins.some((a) => a.uid === target);
}

export function parseMembers(val: Raw): GroupMember[] {
  return Object.entries(val ?? {})
    .map(([uid, v]) => ({ uid, name: String((v as { name?: unknown }).name ?? '?') }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

export function parseVoice(val: Raw): Record<string, VoiceMember[]> {
  const out: Record<string, VoiceMember[]> = {};
  for (const [cid, members] of Object.entries(val ?? {})) {
    const list = Object.entries((members ?? {}) as Record<string, { name?: unknown; at?: unknown }>)
      .map(([uid, m]) => ({ uid, name: String(m.name ?? '?'), at: Number(m.at ?? 0) }))
      .sort((a, b) => a.at - b.at);
    if (list.length) out[cid] = list;
  }
  return out;
}

export function parseMessages(val: Raw): GroupMessage[] {
  return Object.entries(val ?? {})
    .map(([id, v]) => {
      const m = v as {
        from?: unknown;
        text?: unknown;
        at?: unknown;
        reply?: { id?: unknown; name?: unknown; text?: unknown };
        edited?: unknown;
        reactions?: Record<string, unknown>;
      };
      return {
        id,
        from: String(m.from ?? ''),
        text: String(m.text ?? ''),
        at: Number(m.at ?? 0),
        pending: false,
        ...(m.reply
          ? { reply: { id: String(m.reply.id ?? ''), name: String(m.reply.name ?? ''), text: String(m.reply.text ?? '') } }
          : {}),
        ...(m.edited ? { edited: true } : {}),
        ...(m.reactions
          ? { reactions: Object.fromEntries(Object.entries(m.reactions).map(([u, e]) => [u, String(e)])) }
          : {}),
      };
    })
    .sort((a, b) => a.id.localeCompare(b.id));
}

export interface DeviceInfo {
  id: string;
  label: string;
}

/** Оставляет только реальные устройства и даёт безымянным понятные подписи. */
export function normalizeDevices(
  list: { deviceId: string; label: string; kind: string }[],
  kind: 'audioinput' | 'audiooutput' | 'videoinput',
): DeviceInfo[] {
  const word = kind === 'audioinput' ? 'Микрофон' : kind === 'videoinput' ? 'Камера' : 'Динамики';
  const seen = new Set<string>();
  const out: DeviceInfo[] = [];
  for (const d of list) {
    // «default» и «communications» дублируют настоящие устройства, а пустой id значит «нет доступа»
    if (
      d.kind !== kind ||
      !d.deviceId ||
      d.deviceId === 'default' ||
      d.deviceId === 'communications'
    )
      continue;
    if (seen.has(d.deviceId)) continue;
    seen.add(d.deviceId);
    out.push({ id: d.deviceId, label: d.label || `${word} ${out.length + 1}` });
  }
  return out;
}

/** Выбранное устройство, если оно ещё подключено, иначе '' (по умолчанию). */
export function resolveDevice(saved: string, list: DeviceInfo[]): string {
  return list.some((d) => d.id === saved) ? saved : '';
}

/** Слово в нужной форме: plural(3, ['участник', 'участника', 'участников']) → «участника». */
export function plural(n: number, forms: [string, string, string]): string {
  const a = Math.abs(n) % 100;
  const b = a % 10;
  if (a > 10 && a < 20) return forms[2];
  if (b > 1 && b < 5) return forms[1];
  if (b === 1) return forms[0];
  return forms[2];
}
