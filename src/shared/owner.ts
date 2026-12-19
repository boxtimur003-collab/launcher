import type { StyleName } from './types';
import { isStyleName } from './styles';

/**
 * «Шутки создателя»: короны, титулы, объявления и события на экране друзей.
 * Хранится в Realtime Database в узле `owner`. Читать его может любой вошедший, писать только создатель
 * (правила firebase/database.rules.json: подтверждённая почта). Проверки здесь нужны для удобства,
 * главная защита в правилах: если менять ограничения, меняйте и их.
 */

export const TITLE_MAX = 24;
export const ANNOUNCE_MAX = 200;
/** Событие показываем, только если оно свежее: опоздавший не должен получить взрыв через час. */
export const EVENT_TTL_MS = 30_000;
/** Объявление висит у друзей неделю, потом исчезает само. */
export const ANNOUNCE_TTL_MS = 7 * 24 * 3_600_000;

export const NICK_ANIMS = ['none', 'rainbow', 'pulse', 'glow', 'shimmer'] as const;
export type NickAnim = (typeof NICK_ANIMS)[number];
export const NICK_ANIM_LABEL: Record<NickAnim, string> = {
  none: 'Без анимации',
  rainbow: 'Радуга',
  pulse: 'Пульс',
  glow: 'Свечение',
  shimmer: 'Блик',
};
/** Тему создателя можно включить всем максимум на трое суток. */
export const THEME_MAX_MS = 3 * 24 * 3_600_000;

export const EVENT_KINDS = ['creeper', 'confetti', 'diamonds', 'snow', 'tnt'] as const;
export type EventKind = (typeof EVENT_KINDS)[number];

export const EVENT_LABEL: Record<EventKind, string> = {
  creeper: 'Крипер',
  confetti: 'Конфетти',
  diamonds: 'Алмазный дождь',
  snow: 'Снегопад',
  tnt: 'Динамит',
};

export interface OwnerAnnounce {
  text: string;
  at: number;
}
export interface OwnerEvent {
  kind: EventKind;
  at: number;
}
export interface OwnerNickStyle {
  color: string;
  anim: NickAnim;
}
export interface OwnerTheme {
  style: StyleName;
  until: number;
  at: number;
}
export interface OwnerData {
  /** uid создателя: ему рисуем корону. Записывает сам создатель, когда открывает свой раздел. */
  uid: string | null;
  titles: Record<string, string>;
  announce: OwnerAnnounce | null;
  event: OwnerEvent | null;
  nickStyle: OwnerNickStyle | null;
  theme: OwnerTheme | null;
}

export const emptyOwner = (): OwnerData => ({
  uid: null,
  titles: {},
  announce: null,
  event: null,
  nickStyle: null,
  theme: null,
});

export function cleanTitle(raw: string): string {
  return raw.replace(/\s+/g, ' ').trim().slice(0, TITLE_MAX);
}

export function isEventKind(v: unknown): v is EventKind {
  return typeof v === 'string' && (EVENT_KINDS as readonly string[]).includes(v);
}

/** Один стиль ника `{color, anim}`: всё, что не подходит, отбрасываем. */
export function parseNickStyle(val: unknown): OwnerNickStyle | null {
  const n = val as { color?: unknown; anim?: unknown } | null | undefined;
  if (!n || typeof n.color !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(n.color)) return null;
  const anim = (NICK_ANIMS as readonly unknown[]).includes(n.anim) ? (n.anim as NickAnim) : 'none';
  return { color: n.color, anim };
}

/** Узел `nickStyles`: у каждого игрока свой стиль ника, пишет его только сам игрок. */
export function parseNickStyles(val: unknown): Record<string, OwnerNickStyle> {
  const out: Record<string, OwnerNickStyle> = {};
  if (!val || typeof val !== 'object') return out;
  for (const [uid, raw] of Object.entries(val as Record<string, unknown>)) {
    const st = parseNickStyle(raw);
    if (st) out[uid] = st;
  }
  return out;
}

/** Разбор узла `owner` из базы: всё, что не подходит, молча отбрасываем (запись могла быть кривой). */
export function parseOwner(val: unknown): OwnerData {
  const out = emptyOwner();
  if (!val || typeof val !== 'object') return out;
  const v = val as Record<string, unknown>;
  if (typeof v['uid'] === 'string' && v['uid']) out.uid = v['uid'];
  if (v['titles'] && typeof v['titles'] === 'object') {
    for (const [uid, t] of Object.entries(v['titles'] as Record<string, unknown>)) {
      if (typeof t !== 'string') continue;
      const title = cleanTitle(t);
      if (title) out.titles[uid] = title;
    }
  }
  const a = v['announce'] as { text?: unknown; at?: unknown } | undefined;
  if (a && typeof a.text === 'string' && a.text.trim() && Number.isFinite(Number(a.at))) {
    out.announce = { text: a.text.slice(0, ANNOUNCE_MAX), at: Number(a.at) };
  }
  const e = v['event'] as { kind?: unknown; at?: unknown } | undefined;
  if (e && isEventKind(e.kind) && Number.isFinite(Number(e.at))) {
    out.event = { kind: e.kind, at: Number(e.at) };
  }
  out.nickStyle = parseNickStyle(v['nickStyle']);
  const t = v['theme'] as { style?: unknown; until?: unknown; at?: unknown } | undefined;
  if (
    t &&
    isStyleName(t.style) &&
    Number.isFinite(Number(t.until)) &&
    Number.isFinite(Number(t.at))
  ) {
    out.theme = { style: t.style, until: Number(t.until), at: Number(t.at) };
  }
  return out;
}

/** Тема от создателя действует, пока не пришло время `until` (с поправкой часов к серверу). */
export function isThemeActive(t: OwnerTheme, now: number, offset = 0): boolean {
  return now + offset < t.until;
}

/** `offset` — поправка часов к серверу (`.info/serverTimeOffset`), у друзей часы могут врать. */
export function isEventFresh(e: OwnerEvent, now: number, offset = 0): boolean {
  const age = now + offset - e.at;
  return age > -5_000 && age < EVENT_TTL_MS;
}

export function isAnnounceFresh(a: OwnerAnnounce, now: number, offset = 0): boolean {
  return now + offset - a.at < ANNOUNCE_TTL_MS;
}
