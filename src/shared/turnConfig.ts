/**
 * Чистая логика настройки TURN из самого лаунчера (без браузера и Firebase, поэтому её можно тестировать).
 * Хранится в Firestore: документ config/turn. Писать в него может только создатель лаунчера,
 * главная защита здесь не клиент, а правила firebase/firestore.rules: проверки в этом файле лишь для удобства.
 *
 * Если менять ограничения (число адресов, длины, формат адреса), их нужно менять и в firestore.rules.
 */
import type { TurnServer } from './turn';

/** Почта создателя. Та же почта прописана в firebase/firestore.rules. */
export const TURN_ADMIN_EMAIL = 'boxtimur003@gmail.com';

export const TURN_MAX_URLS = 6;
export const TURN_MAX_URL_LENGTH = 200;
export const TURN_MAX_USERNAME = 128;
export const TURN_MAX_CREDENTIAL = 256;

/** Почта совпадает с почтой создателя (без учёта регистра и пробелов по краям). */
export function isTurnAdminEmail(email: string | null | undefined): boolean {
  return typeof email === 'string' && email.trim().toLowerCase() === TURN_ADMIN_EMAIL;
}

/**
 * Раздел настроек TURN доступен только создателю с ПОДТВЕРЖДЁННОЙ почтой.
 * Без подтверждения любой мог бы зарегистрироваться на чужую почту.
 */
export function isTurnAdmin(
  email: string | null | undefined,
  emailVerified: boolean | null | undefined,
): boolean {
  return emailVerified === true && isTurnAdminEmail(email);
}

/** turn:хост[:порт][?transport=udp|tcp], то же правило записано в firestore.rules. */
const URL_SHAPE = /^(turns?):([A-Za-z0-9._-]+)(?::([0-9]{1,5}))?(?:\?transport=(udp|tcp))?$/;

/** Объяснение, чем плох адрес, или null, если адрес подходит. */
export function turnUrlProblem(url: string): string | null {
  if (url.length > TURN_MAX_URL_LENGTH) return 'слишком длинный адрес';
  if (/^stuns?:/i.test(url))
    return 'это STUN, а нужен адрес, который начинается с turn: или turns:';
  if (!/^turns?:/.test(url)) return 'адрес должен начинаться с turn: или turns:';
  const m = URL_SHAPE.exec(url);
  if (!m) {
    return 'ожидается вид turn:адрес:порт или turn:адрес:порт?transport=tcp (без пробелов и слэшей)';
  }
  if (m[3] !== undefined) {
    const port = Number(m[3]);
    if (port < 1 || port > 65535) return 'порт должен быть от 1 до 65535';
  }
  return null;
}

/** Как лаунчер будет соединяться с этим адресом. */
export function turnTransport(url: string): 'udp' | 'tcp' | 'tls' {
  if (url.startsWith('turns:')) return 'tls';
  return /\?transport=tcp$/.test(url) ? 'tcp' : 'udp';
}

export interface UrlLines {
  urls: string[];
  errors: string[];
}

/** Разбирает текст «по одному адресу в строке»: пустые строки пропускает, повторы убирает. */
export function parseUrlLines(text: string): UrlLines {
  const urls: string[] = [];
  const errors: string[] = [];
  text.split(/\r?\n/).forEach((raw, i) => {
    // схему (turn:/turns:) приводим к нижнему регистру: правила Firestore ждут именно так
    const line = raw.trim().replace(/^(turns?):/i, (s) => s.toLowerCase());
    if (!line) return;
    const problem = turnUrlProblem(line);
    if (problem) errors.push(`Строка ${i + 1}: ${problem}.`);
    else if (!urls.includes(line)) urls.push(line);
  });
  if (urls.length + errors.length === 0) errors.push('Впишите хотя бы один адрес сервера.');
  if (urls.length > TURN_MAX_URLS) {
    errors.push(`Адресов может быть не больше ${TURN_MAX_URLS}.`);
  }
  return { urls, errors };
}

export interface TurnForm {
  urlsText: string;
  username: string;
  credential: string;
}

export interface TurnFormResult {
  ok: boolean;
  errors: string[];
  /** Готовые к проверке и сохранению данные (есть только при ok). */
  config: TurnServer | null;
}

/** Есть ли пробел, перенос строки или другой управляющий символ. */
function hasBlankOrControl(value: string): boolean {
  if (/\s/.test(value)) return true;
  for (let i = 0; i < value.length; i++) {
    const c = value.charCodeAt(i);
    if (c < 32 || c === 127) return true;
  }
  return false;
}

function secretProblem(label: string, value: string, max: number): string | null {
  const name = `${label[0]!.toUpperCase()}${label.slice(1)}`;
  if (!value) return `Введите ${label}.`;
  if (value.length > max) return `${name}: не больше ${max} символов.`;
  if (hasBlankOrControl(value)) return `${name}: без пробелов и переносов строк.`;
  return null;
}

/** Проверка формы раздела «Сеть звонков (TURN)». Значения не пишутся в журнал и не попадают в тексты ошибок. */
export function validateTurnForm(form: TurnForm): TurnFormResult {
  const { urls, errors } = parseUrlLines(form.urlsText);
  const username = form.username.trim();
  const credential = form.credential.trim();
  const u = secretProblem('логин', username, TURN_MAX_USERNAME);
  if (u) errors.push(u);
  const c = secretProblem('пароль', credential, TURN_MAX_CREDENTIAL);
  if (c) errors.push(c);
  if (errors.length > 0) return { ok: false, errors, config: null };
  return { ok: true, errors: [], config: { urls, username, credential } };
}

/** Одинаковые настройки дают одинаковый отпечаток: по нему видно, менялась ли форма после проверки. */
export function turnFingerprint(c: TurnServer): string {
  return JSON.stringify([c.urls, c.username, c.credential]);
}

/** Документ config/turn, прочитанный из Firestore. */
export interface TurnCloud extends TurnServer {
  updatedAt: number | null;
  updatedBy: string;
}

function millis(v: unknown): number | null {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  const f = (v as { toMillis?: unknown } | null)?.toMillis;
  if (typeof f === 'function') {
    const n = (f as () => unknown).call(v);
    return typeof n === 'number' && Number.isFinite(n) ? n : null;
  }
  return null;
}

/** Разбирает документ из базы. Ничего не доверяет: неверная форма даёт null, и звонки идут как раньше. */
export function parseTurnDoc(data: unknown): TurnCloud | null {
  if (typeof data !== 'object' || data === null) return null;
  const d = data as Record<string, unknown>;
  if (!Array.isArray(d['urls'])) return null;
  if (typeof d['username'] !== 'string' || typeof d['credential'] !== 'string') return null;
  return {
    urls: d['urls'].filter((u): u is string => typeof u === 'string'),
    username: d['username'],
    credential: d['credential'],
    updatedAt: millis(d['updatedAt']),
    updatedBy: typeof d['updatedBy'] === 'string' ? d['updatedBy'] : '',
  };
}

// ---------- результат проверки ----------

export type ProbeStatus = 'ok' | 'auth' | 'unreachable' | 'error';

export interface ProbeError {
  code: number;
  text: string;
}

export interface ProbeFacts {
  url: string;
  /** Сколько relay-кандидатов получено. */
  relay: number;
  /** Ошибки, о которых сообщил браузер (icecandidateerror). */
  errors: ProbeError[];
  /** Время вышло, а ответа так и не было. */
  timedOut: boolean;
}

export interface ProbeVerdict {
  status: ProbeStatus;
  message: string;
}

const TRANSPORT_NAME = { udp: 'по UDP', tcp: 'по TCP', tls: 'по TLS' } as const;

/** Что именно случилось с одним адресом, понятными словами. */
export function classifyProbe(f: ProbeFacts): ProbeVerdict {
  if (f.relay > 0) return { status: 'ok', message: 'Работает: сервер выдал адрес-посредник.' };
  // 401: сервер ответил, но логин или пароль не подошли
  if (f.errors.some((e) => e.code === 401)) {
    return {
      status: 'auth',
      message: 'Сервер ответил, но отклонил логин или пароль. Проверьте их и ещё раз.',
    };
  }
  const tls = turnTransport(f.url) === 'tls';
  if (f.timedOut || f.errors.length === 0 || f.errors.some((e) => e.code === 701)) {
    const how = TRANSPORT_NAME[turnTransport(f.url)];
    return {
      status: 'unreachable',
      message:
        `Сервер не отвечает ${how}. Проверьте адрес и порт, запущен ли coturn, открыт ли порт на сервере, ` +
        'и не блокирует ли его ваша сеть.' +
        (tls ? ' Для turns: адрес должен быть доменом, на который выпущен сертификат.' : ''),
    };
  }
  const e = f.errors[0]!;
  if (e.code === 0) {
    return {
      status: 'error',
      message: 'Браузер не принял эти настройки сервера. Проверьте адрес.',
    };
  }
  if (e.code === 486) {
    return {
      status: 'error',
      message: 'Сервер ответил: лимит соединений для этого аккаунта исчерпан (код 486).',
    };
  }
  if (e.code === 403) {
    return {
      status: 'error',
      message: 'Сервер отказал в доступе (код 403). Проверьте настройки coturn.',
    };
  }
  return { status: 'error', message: `Сервер вернул ошибку (код ${e.code}).` };
}

export interface ProbeLine extends ProbeVerdict {
  url: string;
}

export type ProbeSummary = 'ok' | 'partial' | 'fail';

/** Общий итог: все адреса работают / часть / ни один. */
export function summarizeProbes(results: ProbeLine[]): ProbeSummary {
  const ok = results.filter((r) => r.status === 'ok').length;
  if (results.length > 0 && ok === results.length) return 'ok';
  return ok > 0 ? 'partial' : 'fail';
}
