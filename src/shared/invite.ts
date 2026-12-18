/**
 * Приглашения открыть мир для сети. Лежат в Realtime Database: `worldInvites/{кому}/{от кого}`.
 * ask  — «открой мир, я хочу к тебе»; open — «я открыл мир, заходи».
 */
import type { PlayInfo } from './activity';

export type InviteKind = 'ask' | 'open';

export interface WorldInvite {
  from: string;
  name: string;
  kind: InviteKind;
  at: number;
}

export function parseInvites(val: Record<string, unknown> | null | undefined): WorldInvite[] {
  const out: WorldInvite[] = [];
  for (const [from, raw] of Object.entries(val ?? {})) {
    const v = raw as { name?: unknown; kind?: unknown; at?: unknown } | null;
    if (!v || typeof v.name !== 'string' || !v.name) continue;
    if (v.kind !== 'ask' && v.kind !== 'open') continue;
    out.push({ from, name: v.name.slice(0, 20), kind: v.kind, at: Number(v.at ?? 0) });
  }
  return out.sort((a, b) => a.at - b.at);
}

/**
 * Можно ли предложить другу открыть мир: он играет, но ещё не в открытом мире и не на сервере.
 * Если друг скрыл, где играет, `where` неизвестен: предложение всё равно можно отправить.
 */
export function canAskToOpen(p: (PlayInfo & { state: 'online' | 'playing' }) | undefined): boolean {
  if (!p || p.state !== 'playing') return false;
  return p.where === undefined || p.where === 'single' || p.where === 'menu';
}

/** Приглашение старше этого считается забытым. */
export const INVITE_TTL_MS = 10 * 60_000;

export function isFresh(i: WorldInvite, now = Date.now()): boolean {
  return i.at === 0 || now - i.at < INVITE_TTL_MS;
}
