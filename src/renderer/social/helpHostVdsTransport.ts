/** Pure scoped HTTPS transport. No native IPC, no URL or route from user input,
 * no token persistence. The production boundary separately pins both origins. */
import { HELP_TILES, validHelpScope, sameHelpScope } from './helpConsent';
import type { GuidanceAuth, GuidanceLease, GuidanceRpc } from './helpGuidance';
const REQUEST_MAX = 4096,
  RESPONSE_MAX = 16384,
  TIMEOUT_MS = 3000;
const BROKER = '/v1/help-broker',
  ENROLL = '/v1/owner-enrollment';
const fail = () => Error('Сервис помощи недоступен');
const id = (s: unknown): s is string => typeof s === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(s);
const int = (n: unknown): n is number => Number.isSafeInteger(n) && Number(n) >= 0;
const exact = (v: unknown, keys: string[]): v is Record<string, unknown> =>
  !!v &&
  typeof v === 'object' &&
  !Array.isArray(v) &&
  [Object.prototype, null].includes(Object.getPrototypeOf(v)) &&
  Reflect.ownKeys(v).length === keys.length &&
  keys.every(
    (k) =>
      Object.hasOwn(v, k) &&
      Object.getOwnPropertyDescriptor(v, k)?.enumerable === true &&
      Object.hasOwn(Object.getOwnPropertyDescriptor(v, k)!, 'value'),
  );
const tile = (x: unknown) => typeof x === 'string' && (HELP_TILES as readonly string[]).includes(x);
const b64 = (x: unknown, n: number) =>
  typeof x === 'string' && x.length === n && /^[A-Za-z0-9_-]+$/.test(x);
const nonce = (x: unknown): x is string => typeof x === 'string' && /^[a-f0-9]{64}$/.test(x);
const same = (a: GuidanceAuth | null, b: GuidanceAuth) =>
  !!a && a.uid === b.uid && a.epoch === b.epoch;
export function exactGuidanceHttpsOrigin(raw: unknown): string | null {
  if (typeof raw !== 'string' || raw.length > 254 || raw === 'null') return null;
  try {
    const u = new URL(raw);
    return u.protocol === 'https:' &&
      u.origin === raw &&
      u.pathname === '/' &&
      !u.username &&
      !u.password &&
      !u.search &&
      !u.hash &&
      !u.port &&
      u.hostname.includes('.') &&
      u.hostname !== 'localhost' &&
      !/^[\d.]+$/.test(u.hostname) &&
      !u.hostname.startsWith('[')
      ? raw
      : null;
  } catch {
    return null;
  }
}
export interface GuidanceOriginPins {
  apiOrigin: string | null;
  appOrigin: string | null;
  actualOrigin: string;
  secureContext: boolean;
}
export interface GuidanceTokenSource extends GuidanceLease {
  token(
    expected: GuidanceAuth,
    signal: AbortSignal,
    ownerEnrollment: boolean,
  ): Promise<string | null>;
}
function scopePayload(p: unknown) {
  return exact(p, ['request', 'generation']) && id(p.request) && id(p.generation);
}
function surface(p: unknown) {
  return (
    exact(p, ['selected', 'marker']) && [p.selected, p.marker].every((x) => x === null || tile(x))
  );
}
function brokerPayload(op: unknown, p: unknown): boolean {
  if (op === 'current') return exact(p, []);
  if (op === 'request') return exact(p, ['ownerUid']) && id(p.ownerUid);
  if (op === 'action')
    return (
      exact(p, ['request', 'generation', 'tile', 'operation']) &&
      id(p.request) &&
      id(p.generation) &&
      tile(p.tile) &&
      (p.operation === 'highlight' || p.operation === 'choose')
    );
  if (op === 'heartbeat')
    return (
      scopePayload(p) ||
      (exact(p, ['request', 'generation', 'surface']) &&
        id(p.request) &&
        id(p.generation) &&
        surface(p.surface))
    );
  return ['accept', 'consent', 'pause', 'resume', 'stop'].includes(String(op)) && scopePayload(p);
}
function brokerRequest(x: unknown): x is Record<string, unknown> {
  if (exact(x, ['action', 'publicKey']) && x.action === 'issueDevice')
    return (
      exact(x.publicKey, ['kty', 'crv', 'x', 'y']) &&
      x.publicKey.kty === 'EC' &&
      x.publicKey.crv === 'P-256' &&
      b64(x.publicKey.x, 43) &&
      b64(x.publicKey.y, 43)
    );
  if (exact(x, ['action', 'challenge', 'signature']) && x.action === 'registerDevice')
    return id(x.challenge) && b64(x.signature, 86);
  return (
    exact(x, ['action', 'op', 'device', 'generation', 'seq', 'at', 'payload', 'signature']) &&
    x.action === 'command' &&
    typeof x.op === 'string' &&
    id(x.device) &&
    id(x.generation) &&
    int(x.seq) &&
    x.seq > 0 &&
    int(x.at) &&
    b64(x.signature, 86) &&
    brokerPayload(x.op, x.payload)
  );
}
function actionView(a: unknown, s: Record<string, unknown>) {
  return (
    exact(a, ['scope', 'sequence', 'tile', 'operation', 'at', 'expiresAt']) &&
    validHelpScope(s.scope) &&
    sameHelpScope(s.scope, a.scope) &&
    int(a.sequence) &&
    a.sequence > 0 &&
    tile(a.tile) &&
    (a.operation === 'highlight' || a.operation === 'choose') &&
    int(a.at) &&
    int(a.expiresAt) &&
    a.expiresAt > a.at &&
    a.expiresAt - a.at <= 1000
  );
}
function surfaceView(a: unknown, s: Record<string, unknown>) {
  return (
    exact(a, ['scope', 'sequence', 'selected', 'marker', 'at', 'expiresAt']) &&
    validHelpScope(s.scope) &&
    sameHelpScope(s.scope, a.scope) &&
    int(a.sequence) &&
    a.sequence > 0 &&
    [a.selected, a.marker].every((x) => x === null || tile(x)) &&
    int(a.at) &&
    int(a.expiresAt) &&
    a.expiresAt > a.at &&
    a.expiresAt - a.at <= 1800
  );
}
function brokerReply(request: Record<string, unknown>, r: unknown): boolean {
  if (request.action === 'issueDevice')
    return (
      exact(r, ['challenge', 'nonce', 'expiresAt']) &&
      id(r.challenge) &&
      id(r.nonce) &&
      int(r.expiresAt) &&
      r.expiresAt > Date.now() &&
      r.expiresAt <= Date.now() + 30000
    );
  if (request.action === 'registerDevice')
    return (
      exact(r, ['device', 'generation', 'expiresAt', 'ownerUid']) &&
      id(r.device) &&
      id(r.generation) &&
      id(r.ownerUid) &&
      int(r.expiresAt) &&
      r.expiresAt > Date.now() &&
      r.expiresAt <= Date.now() + 1800000
    );
  if (exact(r, ['ok'])) return request.op === 'stop' && r.ok === true;
  if (exact(r, ['none'])) return request.op === 'current' && r.none === true;
  if (exact(r, ['ended'])) return request.op !== 'stop' && r.ended === true;
  if (!r || typeof r !== 'object' || Array.isArray(r) || request.op === 'stop') return false;
  const s = r as Record<string, unknown>,
    keys = ['scope', 'phase', 'expiresAt', 'hostHeartbeat', 'helperHeartbeat'];
  for (const optional of ['reason', 'action', 'surface'])
    if (Object.hasOwn(s, optional)) keys.push(optional);
  return (
    exact(s, keys) &&
    validHelpScope(s.scope) &&
    ['requested', 'helper-accepted', 'active', 'paused', 'ended'].includes(String(s.phase)) &&
    int(s.expiresAt) &&
    int(s.hostHeartbeat) &&
    int(s.helperHeartbeat) &&
    (!Object.hasOwn(s, 'reason') ||
      ['stopped', 'expired', 'device closed'].includes(String(s.reason))) &&
    (!Object.hasOwn(s, 'action') || (s.phase === 'active' && actionView(s.action, s))) &&
    (!Object.hasOwn(s, 'surface') || (s.phase === 'active' && surfaceView(s.surface, s)))
  );
}
export type EnrollmentStart =
  { status: 'already-enrolled' } | { status: 'confirm-required'; expiresAt: number };
export class HostVdsGuidanceTransport {
  private closed = false;
  private off: (() => void) | null = null;
  private controllers = new Set<AbortController>();
  private challenge: { value: string; expiresAt: number } | null = null;
  private enrollmentBusy = false;
  private constructor(
    private apiOrigin: string,
    private source: GuidanceTokenSource,
    private initial: GuidanceAuth,
    private fetcher: typeof fetch,
  ) {}
  static create(
    pins: GuidanceOriginPins,
    source: GuidanceTokenSource,
    fetcher: typeof fetch = fetch,
  ): HostVdsGuidanceTransport | null {
    const api = exactGuidanceHttpsOrigin(pins.apiOrigin),
      app = exactGuidanceHttpsOrigin(pins.appOrigin),
      actual = exactGuidanceHttpsOrigin(pins.actualOrigin);
    if (!api || !app || actual !== app || !pins.secureContext) return null;
    const first = source.current();
    if (!first || !id(first.uid) || !id(first.epoch)) return null;
    const c = new HostVdsGuidanceTransport(api, source, Object.freeze({ ...first }), fetcher);
    const off = source.subscribe(() => {
      if (!c.current()) c.close();
    });
    if (c.closed) {
      off();
      return null;
    }
    c.off = off;
    if (!c.current()) {
      c.close();
      return null;
    }
    return c;
  }
  private current() {
    try {
      return !this.closed && same(this.source.current(), this.initial);
    } catch {
      return false;
    }
  }
  close() {
    if (this.closed) return;
    this.closed = true;
    this.challenge = null;
    for (const c of this.controllers) c.abort();
    this.controllers.clear();
    const off = this.off;
    this.off = null;
    off?.();
  }
  private async send(route: typeof BROKER | typeof ENROLL, data: Record<string, unknown>) {
    if (!this.current()) throw fail();
    const body = JSON.stringify({ data });
    if (new TextEncoder().encode(body).length > REQUEST_MAX) throw fail();
    const controller = new AbortController();
    this.controllers.add(controller);
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    let onAbort!: () => void;
    const aborted = new Promise<never>((_, reject) => {
      onAbort = () => reject(fail());
      controller.signal.addEventListener('abort', onAbort, { once: true });
    });
    try {
      const token = await Promise.race([
        this.source.token(this.initial, controller.signal, route === ENROLL),
        aborted,
      ]);
      if (
        !this.current() ||
        controller.signal.aborted ||
        typeof token !== 'string' ||
        token.length > 8185 ||
        !/^[A-Za-z0-9_.-]+$/.test(token)
      )
        throw fail();
      const url = this.apiOrigin + route,
        result = await Promise.race([
          this.fetcher(url, {
            method: 'POST',
            mode: 'cors',
            redirect: 'error',
            credentials: 'omit',
            cache: 'no-store',
            referrerPolicy: 'no-referrer',
            headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
            body,
            signal: controller.signal,
          }),
          aborted,
        ]);
      if (
        !this.current() ||
        controller.signal.aborted ||
        result.status !== 200 ||
        result.redirected ||
        result.url !== url ||
        !/^application\/json(?:;\s*charset=utf-8)?$/i.test(result.headers.get('content-type') ?? '')
      )
        throw fail();
      const length = result.headers.get('content-length');
      if (length !== null && (!/^\d+$/.test(length) || Number(length) > RESPONSE_MAX)) throw fail();
      const reader = result.body?.getReader();
      if (!reader) throw fail();
      const chunks: Uint8Array[] = [];
      let n = 0;
      try {
        for (;;) {
          const { done, value } = await Promise.race([reader.read(), aborted]);
          if (done) break;
          n += value.length;
          if (n > RESPONSE_MAX) throw fail();
          chunks.push(value);
        }
      } finally {
        void reader.cancel().catch(() => undefined);
        reader.releaseLock();
      }
      const bytes = new Uint8Array(n);
      let cursor = 0;
      for (const chunk of chunks) {
        bytes.set(chunk, cursor);
        cursor += chunk.length;
      }
      const decoded = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
      if (!this.current() || controller.signal.aborted || !exact(decoded, ['result'])) throw fail();
      return decoded.result;
    } catch {
      throw fail();
    } finally {
      clearTimeout(timer);
      controller.signal.removeEventListener('abort', onAbort);
      controller.abort();
      this.controllers.delete(controller);
    }
  }
  readonly call: GuidanceRpc = async (data) => {
    if (!brokerRequest(data)) throw fail();
    const reply = await this.send(BROKER, data);
    if (!this.current() || !brokerReply(data, reply)) throw fail();
    return reply;
  };
  async beginOwnerEnrollment(): Promise<EnrollmentStart> {
    if (this.enrollmentBusy || !this.current()) throw fail();
    this.enrollmentBusy = true;
    this.challenge = null;
    try {
      const r = await this.send(ENROLL, { action: 'begin' });
      if (!this.current()) throw fail();
      if (exact(r, ['status']) && r.status === 'already-enrolled')
        return { status: 'already-enrolled' };
      if (
        !exact(r, ['status', 'challenge', 'expiresAt']) ||
        r.status !== 'confirm-required' ||
        !nonce(r.challenge) ||
        !int(r.expiresAt) ||
        r.expiresAt <= Date.now() ||
        r.expiresAt > Date.now() + 60000
      )
        throw fail();
      this.challenge = { value: r.challenge, expiresAt: r.expiresAt };
      return { status: 'confirm-required', expiresAt: r.expiresAt };
    } finally {
      this.enrollmentBusy = false;
    }
  }
  async confirmOwnerEnrollment(): Promise<{ status: 'enrolled' }> {
    if (this.enrollmentBusy || !this.current()) throw fail();
    const challenge = this.challenge;
    this.challenge = null;
    if (!challenge || challenge.expiresAt <= Date.now()) throw fail();
    this.enrollmentBusy = true;
    try {
      const r = await this.send(ENROLL, {
        action: 'confirm-owner-enrollment',
        challenge: challenge.value,
      });
      if (!this.current() || !exact(r, ['status']) || r.status !== 'enrolled') throw fail();
      return { status: 'enrolled' };
    } finally {
      this.enrollmentBusy = false;
    }
  }
}
