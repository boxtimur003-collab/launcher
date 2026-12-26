/**
 * Где сейчас игрок в Minecraft. Определяется по строкам лога игры, поэтому это «лучшее
 * приближение»: выход с чужого сервера в меню игра в лог не пишет, и статус сменится
 * при следующем событии (вход в мир, на другой сервер или закрытие игры).
 */
import { LOADER_LABEL, type Loader } from './types';

export type PlayWhere = 'menu' | 'servers' | 'single' | 'server' | 'lan';

export interface Activity {
  where: PlayWhere;
  /** Локальное начало текущего сеанса; меняется при переходе в другой мир/сервер. */
  startedAt?: number;
  /** Название мира (одиночная игра или открытый для сети мир). */
  world?: string;
  /** Локальный идентификатор загруженного мира, никогда не публикуется. */
  session?: string;
  /** Адрес сервера в виде `хост` или `хост:порт` (порт 25565 не пишем). */
  server?: string;
  /** Порт, на котором мир открыт для сети. */
  lanPort?: number;
  /** Адрес этого компьютера в локальной сети (ставит главный процесс). */
  lanIp?: string;
}

export const MENU: Activity = { where: 'menu' };

const RE_INTEGRATED = /Starting integrated minecraft server/i;
const RE_CONNECT = /Connecting to ([^\s,]+), (\d{1,5})\s*$/;
const RE_LAN = /(?:Started serving on|Local game hosted on port) \[?(\d{1,5})\]?/i;
const RE_STOP = /\]: Stopping server\s*$/;

export function isPort(n: number): boolean {
  return Number.isInteger(n) && n >= 1 && n <= 65535;
}

/** Состояние после очередной строки лога; без изменений возвращает тот же объект. */
export function nextActivity(prev: Activity, line: string): Activity {
  if (RE_INTEGRATED.test(line)) return { where: 'single' };

  const lan = RE_LAN.exec(line);
  if (lan && isPort(Number(lan[1]))) {
    return {
      where: 'lan',
      world: prev.where === 'single' || prev.where === 'lan' ? prev.world : undefined,
      lanPort: Number(lan[1]),
    };
  }

  const conn = RE_CONNECT.exec(line);
  if (conn && isPort(Number(conn[2])) && conn[1]!.length <= 120) {
    const port = Number(conn[2]);
    return { where: 'server', server: port === 25565 ? conn[1]! : `${conn[1]}:${port}` };
  }

  if (RE_STOP.test(line) && prev.where !== 'menu') return MENU;
  return prev;
}

export function sameActivity(a: Activity, b: Activity): boolean {
  return (
    a.where === b.where &&
    a.world === b.world &&
    a.session === b.session &&
    a.server === b.server &&
    a.lanPort === b.lanPort &&
    a.lanIp === b.lanIp
  );
}

/** Opening a singleplayer world for LAN does not restart its session timer. */
export function samePlaySession(a: Activity, b: Activity): boolean {
  if (a.where === 'menu' || a.where === 'servers' || b.where === 'menu' || b.where === 'servers') return a.where === b.where;
  if (a.where === 'server' || b.where === 'server') {
    if (a.where !== b.where || !a.server || !b.server) return false;
    const x = parseHostPort(a.server), y = parseHostPort(b.server);
    return Boolean(x && y && x.host.toLowerCase() === y.host.toLowerCase() && x.port === y.port);
  }
  if (a.session && b.session) return a.session === b.session;
  // A fallback log can learn the world name/session ID slightly later.
  return !a.world || !b.world || a.world === b.world;
}

export function timeActivity(previous: Activity, next: Activity, now: number): Activity {
  return { ...next, startedAt: samePlaySession(previous, next) ? previous.startedAt ?? now : now };
}

// ---------- что публикуется для друзей ----------

/** Что друзья видят про игру: лежит в Realtime Database в `status/{uid}`. */
export interface PlayInfo {
  mc?: string;
  loader?: Loader;
  /** Версия загрузчика, чтобы друг мог поставить такую же. */
  lv?: string;
  /** ID проекта на Modrinth, если сборка поставлена как модпак. */
  pack?: string;
  where?: PlayWhere;
  world?: string;
  server?: string;
  /** `ip:порт` мира, открытого для сети. */
  lan?: string;
}

export function versionLabel(p: Pick<PlayInfo, 'mc' | 'loader'>): string {
  if (!p.mc) return 'Minecraft';
  return p.loader && p.loader !== 'vanilla' ? `${LOADER_LABEL[p.loader]} ${p.mc}` : p.mc;
}

/** Строка статуса: «Играет в Fabric 1.20.1 · сервер play.example.com». */
export function describePlaying(p: PlayInfo & { game?: string }): string {
  const v = p.mc ? versionLabel(p) : (p.game ?? 'Minecraft');
  switch (p.where) {
    case 'servers':
      return `Играет в ${v} · выбирает сервер`;
    case 'single':
      return `Играет в ${v} · ${p.world ? `мир «${p.world}»` : 'одиночный мир'}`;
    case 'server':
      return `Играет в ${v} · сервер ${p.server ?? ''}`.trim();
    case 'lan':
      return `Играет в ${v} · мир открыт для сети${p.world ? ` («${p.world}»)` : ''}`;
    default:
      return `Играет в ${v}`;
  }
}

export interface JoinTarget {
  host: string;
  port: number;
}

const HOST_RE = /^[A-Za-z0-9]([A-Za-z0-9._-]{0,251}[A-Za-z0-9])?$/;

export function parseHostPort(raw: string): JoinTarget | null {
  const m = /^([^:\s]+)(?::(\d{1,5}))?$/.exec(raw.trim());
  if (!m || !HOST_RE.test(m[1]!)) return null;
  const port = m[2] ? Number(m[2]) : 25565;
  return isPort(port) ? { host: m[1]!, port } : null;
}

/** К чему можно присоединиться: на сервер или в мир по сети. Иначе null. */
export function joinTarget(p: PlayInfo | undefined): JoinTarget | null {
  if (!p) return null;
  if (p.where === 'server' && p.server && publicServer(p.server)) return parseHostPort(p.server);
  // A relay marker signals a possible tunnel, never a remote network address.
  if (p.where === 'lan' && p.lan === 'relay') return { host: '127.0.0.1', port: 1 };
  if (p.where === 'lan' && p.lan) return parseHostPort(p.lan);
  return null;
}

/** Публикуем только публичные адреса; LAN адреса и туннельный порт не раскрывают IP владельца. */
export function publicServer(raw: string): boolean {
  const target = parseHostPort(raw);
  if (!target) return false;
  const host = target.host.toLowerCase().replace(/\.$/, '');
  if (!host.includes('.') || /\.(local|lan|internal|home|localhost)$/.test(host)) return false;
  const parts = host.split('.');
  if (parts.every((part) => /^\d+$/.test(part))) {
    if (
      parts.length !== 4 ||
      parts.some((p) => Number(p) > 255 || (p.length > 1 && p.startsWith('0')))
    )
      return false;
    const [a, b] = parts.map(Number);
    return (
      a !== 0 &&
      a !== 10 &&
      a !== 127 &&
      a! < 224 &&
      !(a === 169 && b === 254) &&
      !(a === 172 && b! >= 16 && b! <= 31) &&
      !(a === 192 && b === 168) &&
      !(a === 100 && b! >= 64 && b! <= 127)
    );
  }
  return !/^(?:0x[0-9a-f]+|[0-9]+)(?:\.(?:0x[0-9a-f]+|[0-9]+))*$/i.test(host);
}

/** Состояние из локального мода. Истёкшие записи и данные прошлой игры игнорируем. */
export function parseModActivity(
  raw: unknown,
  startedAt: number,
  now = Date.now(),
): Activity | null {
  if (!raw || typeof raw !== 'object') return null;
  const a = raw as Record<string, unknown>;
  if (typeof a.at !== 'number' || a.at < startedAt || a.at < now - 5000 || a.at > now + 1000)
    return null;
  if (a.where === 'menu') return MENU;
  if (a.where === 'servers') return { where: 'servers' };
  if (a.where === 'server' && typeof a.server === 'string' && parseHostPort(a.server)) {
    return { where: 'server', server: a.server.slice(0, 130) };
  }
  const world = typeof a.world === 'string' ? a.world.trim().slice(0, 40) : undefined;
  const session =
    typeof a.session === 'string' && /^[a-f0-9-]{36}$/.test(a.session) ? a.session : undefined;
  if (a.where === 'single') return { where: 'single', world, ...(session ? { session } : {}) };
  if (a.where === 'lan' && typeof a.lanPort === 'number' && isPort(a.lanPort))
    return { where: 'lan', world, lanPort: a.lanPort, ...(session ? { session } : {}) };
  return null;
}

const PRIVATE_V4 = /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/;

/** Две адреса из одной сети (по умолчанию маска /24). Для мира по LAN: из другой сети он недоступен. */
export function sameLan(a: string, b: string): boolean {
  const pa = a.split('.');
  const pb = b.split('.');
  if (pa.length !== 4 || pb.length !== 4) return false;
  return pa[0] === pb[0] && pa[1] === pb[1] && pa[2] === pb[2];
}

export function isPrivateV4(ip: string): boolean {
  return PRIVATE_V4.test(ip);
}

// ---------- статус для друзей ----------

export interface StatusInstance {
  name: string;
  mcVersion: string;
  loader: Loader;
  loaderVersion: string | null;
  packProject?: string | null;
}

/**
 * Значение для `status/{uid}`. Без запущенной игры — просто «в сети».
 * Если игрок отключил показ активности, друзья видят только «играет» без подробностей.
 */
export function buildStatus(
  inst: StatusInstance | null,
  activity: Activity | null,
  share: boolean,
): Record<string, string> {
  if (!inst) return { state: 'online' };
  if (!share) return { state: 'playing' };
  const out: Record<string, string> = {
    state: 'playing',
    game: inst.name.slice(0, 80),
    mc: inst.mcVersion.slice(0, 20),
    loader: inst.loader,
  };
  if (inst.loaderVersion) out['lv'] = inst.loaderVersion.slice(0, 40);
  if (inst.packProject) out['pack'] = inst.packProject.slice(0, 64);
  const a = activity ?? MENU;
  out['where'] = a.where;
  if (a.world) out['world'] = a.world.slice(0, 40);
  if (a.where === 'server' && a.server && publicServer(a.server))
    out['server'] = a.server.slice(0, 130);
  // без локальной сети тоже можно зайти (через туннель), поэтому IP не обязателен
  if (a.where === 'lan' && a.lanPort) out['lan'] = 'relay';
  return out;
}
