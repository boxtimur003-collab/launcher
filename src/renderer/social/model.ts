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
