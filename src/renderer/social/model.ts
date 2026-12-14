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
