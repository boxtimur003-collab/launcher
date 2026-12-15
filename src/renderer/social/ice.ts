import { TURN_SERVERS, type TurnServer } from '../../shared/turn';
import { parseTurnDoc } from '../../shared/turnConfig';

export interface IceServer {
  urls: string[];
  username?: string;
  credential?: string;
}

const STUN: IceServer[] = [
  {
    urls: [
      'stun:stun.l.google.com:19302',
      'stun:stun1.l.google.com:19302',
      'stun:stun.cloudflare.com:3478',
    ],
  },
];

const TURN_URL = /^turns?:[^\s/?]+(\?transport=(udp|tcp))?$/;

/** Оставляет только корректные записи TURN: ошибка в одной не должна ломать звонки целиком. */
export function validTurn(list: TurnServer[]): TurnServer[] {
  return list
    .map((t) => ({ ...t, urls: t.urls.filter((u) => TURN_URL.test(u)) }))
    .filter((t) => t.urls.length > 0 && t.username.trim() !== '' && t.credential.trim() !== '');
}

export type TurnSource = 'cloud' | 'fallback';

/**
 * Какие TURN-серверы действуют сейчас. Настройка из Firestore (config/turn) важнее запасной из turn.ts.
 * Нет документа, неверная форма или ни одной корректной записи: берём запасной вариант (по умолчанию пустой,
 * то есть только STUN, как раньше).
 */
export function resolveTurn(
  cloudDoc: unknown,
  fallback: TurnServer[] = TURN_SERVERS,
): { servers: TurnServer[]; source: TurnSource } {
  const cloud = parseTurnDoc(cloudDoc);
  if (cloud) {
    const servers = validTurn([
      { urls: cloud.urls, username: cloud.username, credential: cloud.credential },
    ]);
    if (servers.length > 0) return { servers, source: 'cloud' };
  }
  return { servers: validTurn(fallback), source: 'fallback' };
}

export function buildIceServers(turn: TurnServer[] = TURN_SERVERS): IceServer[] {
  return [...STUN, ...validTurn(turn)];
}

export const hasTurn = (turn: TurnServer[] = TURN_SERVERS): boolean => validTurn(turn).length > 0;

export interface CandidateCounts {
  host: number;
  srflx: number;
  relay: number;
}

/** Человеческое объяснение, почему не удалось соединиться. */
export function explainFailure(c: CandidateCounts, turnConfigured: boolean): string {
  if (turnConfigured && c.relay === 0) {
    return 'Сервер-посредник (TURN) не отвечает. Возможно, сеть блокирует его или неверны логин и пароль.';
  }
  if (c.srflx === 0 && c.relay === 0) {
    return turnConfigured
      ? 'Не удалось определить внешний адрес: сеть, похоже, блокирует звонки.'
      : 'Не удалось определить внешний адрес: сеть, похоже, блокирует звонки. Нужен TURN-сервер.';
  }
  return turnConfigured
    ? 'Соединиться не удалось даже через сервер-посредник. Попробуйте позвонить ещё раз.'
    : 'Прямое соединение не прошло: у вас или у собеседника строгий роутер. Нужен TURN-сервер.';
}
