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
 * Скрытая активность и главное меню не допускают запросов на открытие мира.
 */
export function canAskToOpen(p: (PlayInfo & { state: 'online' | 'playing' }) | undefined): boolean {
  if (!p || p.state !== 'playing') return false;
  return p.where === 'single';
}

/** Приглашение старше этого считается забытым. */
export const INVITE_TTL_MS = 10 * 60_000;

export function isFresh(i: WorldInvite, now = Date.now()): boolean {
  return i.at === 0 || now - i.at < INVITE_TTL_MS;
}

/** In-game host invite stays local until a currently accepted friend is selected.
 * The loaded world identity must match the launcher's fresh activity, not merely a display name. */
export interface HostInviteCommand {
  friendId: string;
  world: string;
  session: string;
}

export function parseHostInviteCommand(raw: string): HostInviteCommand | null {
  if (typeof raw !== 'string' || raw.length > 700) return null;
  try {
    const value = JSON.parse(raw) as Record<string, unknown> | null;
    if (!value || Array.isArray(value) || Object.keys(value).length !== 3) return null;
    const { friendId, world, session } = value;
    if (typeof friendId !== 'string' || !friendId || friendId.length > 260 ||
        typeof world !== 'string' || world.length > 40 ||
        typeof session !== 'string' || !/^[a-f0-9-]{36}$/.test(session)) return null;
    return { friendId, world, session };
  } catch {
    return null;
  }
}

export function matchesHostInvite(command: HostInviteCommand, activity: import('./activity').Activity | undefined): boolean {
  return activity?.where === 'lan' && activity.world === command.world &&
    activity.session === command.session &&
    typeof activity.lanPort === 'number' && Number.isInteger(activity.lanPort) &&
    activity.lanPort >= 1 && activity.lanPort <= 65535;
}

export interface HostAccessCommand {
  friendIds: string[];
  world: string;
  session: string;
}
export function parseHostAccessCommand(raw: string): HostAccessCommand | null {
  if (typeof raw !== 'string' || raw.length > 30_000) return null;
  try {
    const value = JSON.parse(raw) as Record<string, unknown> | null;
    if (!value || Array.isArray(value) || Object.keys(value).length !== 3) return null;
    const {friendIds,world,session}=value;
    if (!Array.isArray(friendIds) || friendIds.length>100 ||
        !friendIds.every(id=>typeof id==='string' && id.length>0 && id.length<=260) ||
        new Set(friendIds).size!==friendIds.length ||
        typeof world!=='string' || world.length>40 ||
        typeof session!=='string' || !/^[a-f0-9-]{36}$/.test(session)) return null;
    return {friendIds:friendIds as string[],world,session};
  }catch{return null;}
}
export function matchesHostAccess(command:HostAccessCommand,activity:import('./activity').Activity|undefined):boolean {
  return (activity?.where==='lan'||activity?.where==='single') &&
    activity.world===command.world && activity.session===command.session;
}

/** Private chat card. A token is only a session label; the live RTDB grant is still authoritative. */
export interface WorldChatInvite { world: string; session: string }
export function parseWorldChatInvite(raw: unknown): WorldChatInvite | null {
  if (!raw || typeof raw!=='object' || Array.isArray(raw)) return null;
  const x=raw as Record<string,unknown>;
  if (Object.keys(x).length!==2 || typeof x.world!=='string' || x.world.length>40 ||
      typeof x.session!=='string' || !/^[a-f0-9-]{36}$/.test(x.session)) return null;
  return {world:x.world,session:x.session};
}
