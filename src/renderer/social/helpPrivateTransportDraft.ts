/** Private versioned transport feasibility only. Not imported by product
 * boundary; legacy transport is unchanged. No real API host/route pins. */
import { GuidanceClient, type GuidanceAuth, type GuidanceRpc } from './helpGuidance';
import { HELP_TILES } from './helpConsent';
import type { GuidanceTokenSource } from './helpHostVdsTransport';
export const ENABLE_PRIVATE_GUIDANCE_TRANSPORT = false;
const PROTOCOL = 'private-ledger-v1';
const FIXTURE_ENDPOINT = 'https://private-guidance-transport.example.invalid/fixture/v1';
const REQUEST_LIMIT = 4096, RESPONSE_LIMIT = 16384, TIMEOUT = 3000;
const fail = () => Error('Private guidance transport unavailable');
const id = (v: unknown): v is string => typeof v === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(v);
const b64 = (v: unknown, length: number) => typeof v === 'string' && v.length === length && /^[A-Za-z0-9_-]+$/.test(v);
const exact = (v: unknown, keys: string[]): v is Record<string, unknown> =>
  !!v && typeof v === 'object' && !Array.isArray(v) &&
  [Object.prototype, null].includes(Object.getPrototypeOf(v)) &&
  Reflect.ownKeys(v).length === keys.length && keys.every(k => {
    const d = Object.getOwnPropertyDescriptor(v, k); return !!d && d.enumerable && Object.hasOwn(d, 'value');
  });
const tile = (v: unknown) => v === null || (HELP_TILES as readonly string[]).includes(v as string);
const scope = (p: unknown) => exact(p, ['request', 'generation']) && id(p.request) && id(p.generation);
function dataValid(d: unknown): boolean {
  if (exact(d, ['action', 'publicKey']) && d.action === 'issueDevice') {
    const k = d.publicKey;
    return exact(k, ['kty', 'crv', 'x', 'y']) && k.kty === 'EC' && k.crv === 'P-256' && b64(k.x, 43) && b64(k.y, 43);
  }
  if (exact(d, ['action', 'challenge', 'nonce', 'signature']) && d.action === 'registerDevice')
    return id(d.challenge) && typeof d.nonce === 'string' && /^[a-f0-9]{64}$/.test(d.nonce) && b64(d.signature, 86);
  if (!exact(d, ['action', 'op', 'device', 'generation', 'seq', 'at', 'payload', 'signature']) || d.action !== 'command' ||
    !id(d.device) || !id(d.generation) || !Number.isSafeInteger(d.seq) || Number(d.seq) < 1 ||
    !Number.isSafeInteger(d.at) || Number(d.at) < 1 || !b64(d.signature, 86)) return false;
  const p = d.payload;
  if (d.op === 'current') return exact(p, []);
  if (d.op === 'request') return exact(p, ['ownerUid']) && id(p.ownerUid);
  if (d.op === 'action') return exact(p, ['request', 'generation', 'tile', 'operation']) && id(p.request) && id(p.generation) &&
    p.tile !== null && tile(p.tile) && typeof p.operation === 'string' && ['highlight', 'choose'].includes(p.operation);
  if (d.op === 'heartbeat') return scope(p) || exact(p, ['request', 'generation', 'surface']) && id(p.request) && id(p.generation) &&
    exact(p.surface, ['selected', 'marker']) && tile(p.surface.selected) && tile(p.surface.marker);
  return typeof d.op === 'string' && ['accept', 'consent', 'pause', 'resume', 'stop'].includes(d.op) && scope(p);
}
const same = (a: GuidanceAuth | null, b: GuidanceAuth) => !!a && a.uid === b.uid && a.epoch === b.epoch;
function abortable<T>(operation: Promise<T>, signal: AbortSignal): Promise<T> {
  if (signal.aborted) return Promise.reject(fail());
  return new Promise<T>((resolve, reject) => {
    const abort = () => reject(fail());
    signal.addEventListener('abort', abort, { once: true });
    operation.then(resolve, reject).finally(() => signal.removeEventListener('abort', abort));
  });
}
function parseUniqueJSON(text: string): unknown {
  let i = 0;
  const ws = () => { while (/[ \t\r\n]/.test(text[i] ?? '')) i++; };
  const string = (): string => {
    // eslint-disable-next-line no-control-regex -- JSON strings reject unescaped controls
    const m = /"(?:[^"\\\u0000-\u001f]|\\(?:["\\/bfnrt]|u[0-9a-fA-F]{4}))*"/y;
    m.lastIndex = i;
    const r = m.exec(text);
    if (!r) throw fail();
    i = m.lastIndex;
    return JSON.parse(r[0]);
  };
  function value(depth: number): unknown {
    if (depth > 24) throw fail();
    ws();
    if (text[i] === '"') return string();
    if (text[i] === '{') {
      i++; const out: Record<string, unknown> = Object.create(null);
      ws(); if (text[i] === '}') { i++; return out; }
      for (;;) {
        ws(); const key = string();
        if (Object.hasOwn(out, key)) throw fail();
        ws(); if (text[i++] !== ':') throw fail();
        out[key] = value(depth + 1);
        ws(); const end = text[i++];
        if (end === '}') return out;
        if (end !== ',') throw fail();
      }
    }
    if (text[i] === '[') {
      i++; const out: unknown[] = [];
      ws(); if (text[i] === ']') { i++; return out; }
      for (;;) {
        out.push(value(depth + 1));
        ws(); const end = text[i++];
        if (end === ']') return out;
        if (end !== ',') throw fail();
      }
    }
    const m = /(?:true|false|null|-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?(?:[eE][+-]?[0-9]+)?)/y;
    m.lastIndex = i;
    const r = m.exec(text);
    if (!r) throw fail();
    i = m.lastIndex;
    const v: unknown = JSON.parse(r[0]);
    if (typeof v === 'number' && !Number.isFinite(v)) throw fail();
    return v;
  }
  const out = value(0); ws();
  if (i !== text.length) throw fail();
  return out;
}
async function responseValue(r: Response, signal: AbortSignal): Promise<unknown> {
  const size = r.headers.get('content-length');
  if (r.status !== 200 || r.redirected || r.url !== FIXTURE_ENDPOINT || !/^application\/json(?:;|$)/i.test(r.headers.get('content-type') ?? '') ||
    size !== null && (!/^\d+$/.test(size) || Number(size) > RESPONSE_LIMIT)) throw fail();
  const reader = r.body?.getReader();
  if (!reader) throw fail();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let total = 0, body = '';
  try {
    for (;;) {
      const { done, value } = await abortable(reader.read(), signal);
      if (done) break;
      total += value.length;
      if (total > RESPONSE_LIMIT) throw fail();
      body += decoder.decode(value, { stream: true });
    }
    const envelope: unknown = parseUniqueJSON(body + decoder.decode());
    if (!exact(envelope, ['protocol', 'result']) || envelope.protocol !== PROTOCOL ||
      !envelope.result || typeof envelope.result !== 'object' || Array.isArray(envelope.result)) throw fail();
    // Existing GuidanceClient validates challenge, device and exact scoped
    // phase/action/surface response before changing its local semantic gate.
    return envelope.result;
  } finally { void reader.cancel().catch(() => undefined); try { reader.releaseLock(); } catch { /* no retained body */ } }
}
type FixtureTransport = { call: GuidanceRpc; close: () => void };
function fixtureTransport(source: GuidanceTokenSource, fetchImpl: typeof fetch): FixtureTransport {
  if (fetchImpl === globalThis.fetch) throw fail();
  const first = source.current();
  if (!first || !id(first.uid) || !id(first.epoch)) throw fail();
  const expected = Object.freeze({ ...first }), controller = new AbortController();
  let closed = false, off: (() => void) | null = null;
  const close = () => { if (!closed) { closed = true; controller.abort(); off?.(); off = null; } };
  off = source.subscribe(close);
  if (closed) { off?.(); off = null; throw fail(); }
  const current = () => !closed && same(source.current(), expected);
  const call: GuidanceRpc = async data => {
    try {
      if (!current() || !exact(data, ['protocol', 'data']) || data.protocol !== PROTOCOL || !dataValid(data.data)) throw fail();
      const body = JSON.stringify(data);
      if (new TextEncoder().encode(body).length > REQUEST_LIMIT) throw fail();
      const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(TIMEOUT)]);
      const token = await abortable(source.token(expected, signal, false), signal);
      if (!current() || signal.aborted || typeof token !== 'string' || token.length > 8192 ||
        !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(token)) throw fail();
      const response = await abortable(fetchImpl(FIXTURE_ENDPOINT, {
        method: 'POST', redirect: 'error', credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer',
        headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json', Accept: 'application/json' },
        body, signal,
      }), signal);
      const result = await responseValue(response, signal);
      if (!current() || signal.aborted) throw fail();
      return result;
    } catch { close(); throw fail(); }
  };
  return Object.freeze({ call, close });
}
/** Production entry always refuses before touching the supplied session.
 * The reviewed real origin/path, server response envelope, CORS and product
 * mounting are still absent. No legacy transport fallback. */
export function connectPrivateHostVdsGuidance(_source: GuidanceTokenSource): Promise<null> {
  return Promise.resolve(null);
}
/** Only synthetic injected transport. Explicit dialect; never calls legacy
 * GuidanceClient.connect, HostVdsGuidanceTransport or a real URL. */
export async function connectPrivateHostVdsGuidanceFixture(source: GuidanceTokenSource, fetchImpl: typeof fetch) {
  const transport = fixtureTransport(source, fetchImpl);
  try {
    const client = await GuidanceClient.connectPrivateLedger(source, transport.call);
    return Object.freeze({ client, close() { client.close(); transport.close(); } });
  } catch { transport.close(); throw fail(); }
}
export function createPrivateHostVdsTransportFixture(source: GuidanceTokenSource, fetchImpl: typeof fetch) {
  return fixtureTransport(source, fetchImpl);
}
