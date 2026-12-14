export interface Friendship {
  id: string;
  otherUid: string;
  name: string;
  state: 'friend' | 'incoming' | 'outgoing';
}

export interface Presence {
  state: 'online' | 'playing';
  game?: string;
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
export interface Group {
  id: string;
  name: string;
  owner: string;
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
      const m = v as { from?: unknown; text?: unknown; at?: unknown };
      return {
        id,
        from: String(m.from ?? ''),
        text: String(m.text ?? ''),
        at: Number(m.at ?? 0),
        pending: false,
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
  kind: 'audioinput' | 'audiooutput',
): DeviceInfo[] {
  const word = kind === 'audioinput' ? 'Микрофон' : 'Динамики';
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
