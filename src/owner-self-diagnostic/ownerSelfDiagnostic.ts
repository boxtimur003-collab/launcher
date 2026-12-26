import type { Auth, User } from 'firebase/auth';
import { TURN_ADMIN_EMAIL } from '../shared/turnConfig';
import { isExactGuidanceRoute, TEMP_OWNER_DIAGNOSTIC_ENABLED } from './routePolicy';
import { checkTemporaryPermit } from './temporaryPermit';

/** Independent diagnostic only. Never grants help or access; never auto-runs. */
export const ENABLE_OWNER_SELF_DIAGNOSTIC = false;
const PROJECT = 'launcher-timor';
const LOOKUP = 'https://identitytoolkit.googleapis.com/v1/accounts:lookup';
const BODY_LIMIT = 32768;
export type DiagnosticResult = Readonly<{
  completed: boolean;
  identityMatches: boolean;
  disabledFieldPresent: boolean;
  disabledExplicitFalse: boolean;
  disabledExplicitTrue: boolean;
  customAttributesFieldPresent: boolean;
  customAttributesObject: boolean;
  workerClaimAbsent: boolean;
  workerClaimTrue: boolean;
  workerClaimExplicitFalse: boolean;
  validSinceFieldPresent: boolean;
  validSinceValid: boolean;
  authTimeMeetsValidSince: boolean;
  googleSubjectMatches: boolean;
}>;
const empty = (): DiagnosticResult =>
  Object.freeze({
    completed: false,
    identityMatches: false,
    disabledFieldPresent: false,
    disabledExplicitFalse: false,
    disabledExplicitTrue: false,
    customAttributesFieldPresent: false,
    customAttributesObject: false,
    workerClaimAbsent: false,
    workerClaimTrue: false,
    workerClaimExplicitFalse: false,
    validSinceFieldPresent: false,
    validSinceValid: false,
    authTimeMeetsValidSince: false,
    googleSubjectMatches: false,
  });
type RecordValue = Record<string, unknown>;
const record = (v: unknown): v is RecordValue => !!v && typeof v === 'object' && !Array.isArray(v);
const own = (v: RecordValue, k: string) => Object.hasOwn(v, k);
const validTime = (v: unknown): v is number =>
  typeof v === 'number' && Number.isSafeInteger(v) && v > 0 && v <= Math.floor(Number.MAX_SAFE_INTEGER / 1000);
const reject = () => Error('diagnostic unavailable');
function abortable<T>(operation: Promise<T>, signal: AbortSignal): Promise<T> {
  if (signal.aborted) return Promise.reject(reject());
  return new Promise<T>((resolve, fail) => {
    const abort = () => fail(reject());
    signal.addEventListener('abort', abort, { once: true });
    operation.then(resolve, fail).finally(() => signal.removeEventListener('abort', abort));
  });
}
// Ambiguous duplicate JSON keys are not an observation. Never interpret
// them as an explicit disabled/worker value; null-prototype object output.
function parseUniqueJSON(text: string): unknown {
  let i = 0;
  const ws = () => { while (/[ \t\r\n]/.test(text[i] ?? '')) i++; };
  const string = (): string => {
    // eslint-disable-next-line no-control-regex -- JSON strings reject unescaped controls
    const m = /"(?:[^"\\\u0000-\u001f]|\\(?:["\\/bfnrt]|u[0-9a-fA-F]{4}))*"/y;
    m.lastIndex = i;
    const r = m.exec(text);
    if (!r) throw reject();
    i = m.lastIndex;
    return JSON.parse(r[0]);
  };
  function value(depth: number): unknown {
    if (depth > 24) throw reject();
    ws();
    if (text[i] === '"') return string();
    if (text[i] === '{') {
      i++; const out: RecordValue = Object.create(null);
      ws(); if (text[i] === '}') { i++; return out; }
      for (;;) {
        ws(); const key = string();
        if (own(out, key)) throw reject();
        ws(); if (text[i++] !== ':') throw reject();
        out[key] = value(depth + 1);
        ws(); const end = text[i++];
        if (end === '}') return out;
        if (end !== ',') throw reject();
      }
    }
    if (text[i] === '[') {
      i++; const out: unknown[] = [];
      ws(); if (text[i] === ']') { i++; return out; }
      for (;;) {
        out.push(value(depth + 1));
        ws(); const end = text[i++];
        if (end === ']') return out;
        if (end !== ',') throw reject();
      }
    }
    const m = /(?:true|false|null|-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?(?:[eE][+-]?[0-9]+)?)/y;
    m.lastIndex = i;
    const r = m.exec(text);
    if (!r) throw reject();
    i = m.lastIndex;
    const v: unknown = JSON.parse(r[0]);
    if (typeof v === 'number' && !Number.isFinite(v)) throw reject();
    return v;
  }
  const out = value(0); ws();
  if (i !== text.length) throw reject();
  return out;
}
async function boundedJSON(response: Response, endpoint: string, signal: AbortSignal): Promise<unknown> {
  const size = response.headers.get('content-length');
  if (
    response.status !== 200 || response.redirected || response.url !== endpoint ||
    !/^application\/json(?:;|$)/i.test(response.headers.get('content-type') ?? '') ||
    (size !== null && (!/^\d+$/.test(size) || Number(size) > BODY_LIMIT))
  ) throw reject();
  const reader = response.body?.getReader();
  if (!reader) throw reject();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let total = 0, text = '';
  try {
    for (;;) {
      const { done, value } = await abortable(reader.read(), signal);
      if (done) break;
      total += value.length;
      if (total > BODY_LIMIT) throw reject();
      text += decoder.decode(value, { stream: true });
    }
    text += decoder.decode();
    return parseUniqueJSON(text);
  } finally {
    void reader.cancel().catch(() => undefined);
    try { reader.releaseLock(); } catch { /* no retained body */ }
  }
}
type TokenResult = {
  token: string;
  claims: RecordValue;
  signInProvider: string | null;
};
type Ports = {
  uid: string;
  email: string;
  apiKey: string;
  projectId: string;
  current: () => boolean;
  focused: () => boolean;
  token: () => Promise<TokenResult>;
  fetchImpl: typeof fetch;
  signal: AbortSignal;
};
function googleSubject(claims: RecordValue): string | null {
  const fb = claims.firebase;
  const ids = record(fb) ? fb.identities : null;
  const google = record(ids) ? ids['google.com'] : null;
  return Array.isArray(google) && google.length === 1 && typeof google[0] === 'string' &&
    google[0].length > 0 && google[0].length <= 512 ? google[0] : null;
}
async function runCore(p: Ports): Promise<DiagnosticResult> {
  try {
    const current = () => !p.signal.aborted && p.current() && p.focused();
    if (!current() || p.projectId !== PROJECT || !/^AIza[A-Za-z0-9_-]{35}$/.test(p.apiKey) ||
      !p.uid || !p.email) return empty();
    // Existing SDK token result only; no sign-in, reauthentication or forced refresh.
    const r = await abortable(p.token(), p.signal);
    if (!current() || r.signInProvider !== 'google.com' || !record(r.claims) ||
      r.claims.sub !== p.uid || r.claims.email !== p.email || r.claims.email_verified !== true ||
      r.claims.aud !== PROJECT || r.claims.iss !== 'https://securetoken.google.com/' + PROJECT ||
      !validTime(r.claims.auth_time) || typeof r.token !== 'string' || r.token.length > 8192 ||
      !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(r.token)) return empty();
    const subject = googleSubject(r.claims);
    if (!subject) return empty();
    const endpoint = LOOKUP + '?key=' + encodeURIComponent(p.apiKey);
    // The only token destination is the fixed official Firebase HTTPS endpoint.
    const response = await abortable(p.fetchImpl(endpoint, {
      method: 'POST', mode: 'cors', redirect: 'error', credentials: 'omit',
      cache: 'no-store', referrerPolicy: 'no-referrer', keepalive: false,
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ idToken: r.token }), signal: p.signal,
    }), p.signal);
    if (!current()) return empty();
    const body = await boundedJSON(response, endpoint, p.signal);
    if (!current() || !record(body) || !Array.isArray(body.users) || body.users.length !== 1 || !record(body.users[0])) return empty();
    const user = body.users[0];
    const identityMatches = user.localId === p.uid && user.email === p.email && user.emailVerified === true;
    if (!identityMatches) return Object.freeze({ ...empty(), completed: true });
    const validSinceFieldPresent = own(user, 'validSince');
    const validSinceValid = typeof user.validSince === 'string' && /^\d{1,13}$/.test(user.validSince) && validTime(Number(user.validSince));
    const customAttributesFieldPresent = own(user, 'customAttributes');
    let claims: unknown = null;
    if (typeof user.customAttributes === 'string' && user.customAttributes.length <= 2048) {
      try { claims = parseUniqueJSON(user.customAttributes); } catch { /* absence/invalid only */ }
    }
    const customAttributesObject = record(claims);
    const workerClaimAbsent = record(claims) && !own(claims, 'timorWorker');
    const workerClaimTrue = record(claims) && own(claims, 'timorWorker') && claims.timorWorker === true;
    const workerClaimExplicitFalse = record(claims) && own(claims, 'timorWorker') && claims.timorWorker === false;
    const providers = Array.isArray(user.providerUserInfo)
      ? user.providerUserInfo.filter((v): v is RecordValue => record(v) && v.providerId === 'google.com') : [];
    // Only booleans. Never return UID, email, provider subject, claims, times,
    // error details, raw response, token or URL. This is not authorization.
    return Object.freeze({
      completed: true, identityMatches,
      disabledFieldPresent: own(user, 'disabled'),
      disabledExplicitFalse: own(user, 'disabled') && user.disabled === false,
      disabledExplicitTrue: own(user, 'disabled') && user.disabled === true,
      customAttributesFieldPresent, customAttributesObject,
      workerClaimAbsent, workerClaimTrue, workerClaimExplicitFalse,
      validSinceFieldPresent, validSinceValid,
      authTimeMeetsValidSince: validSinceValid && r.claims.auth_time >= Number(user.validSince),
      googleSubjectMatches: providers.length === 1 && providers[0].rawId === subject,
    });
  } catch { return empty(); }
}
function ownerEligible(user: User | null): user is User {
  return !!user && user.emailVerified && user.email === TURN_ADMIN_EMAIL &&
    user.providerData.some(p => p.providerId === 'google.com');
}
function routeIsFocused(): boolean {
  return isExactGuidanceRoute(location.href, isSecureContext, window.top === window.self) &&
    document.hasFocus() && !document.hidden;
}
export async function runOwnerSelfDiagnostic(auth: Auth, event: MouseEvent): Promise<DiagnosticResult> {
  // Hard off before touching auth, DOM or network.
  if (!ENABLE_OWNER_SELF_DIAGNOSTIC || !TEMP_OWNER_DIAGNOSTIC_ENABLED) return empty();
  if (!(event instanceof MouseEvent) || event.type !== 'click' || !event.isTrusted ||
    !navigator.userActivation?.isActive || !routeIsFocused()) return empty();
  const user = auth.currentUser, app = auth.app;
  if (!ownerEligible(user) || app.name !== '[DEFAULT]' || app.options.projectId !== PROJECT ||
    app.options.authDomain !== 'launcher-timor.firebaseapp.com' || typeof app.options.apiKey !== 'string') return empty();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);
  const cancel = () => controller.abort();
  const changed = () => { if (!routeIsFocused()) cancel(); };
  let unsubscribe: (() => void) | null = null;
  try {
    unsubscribe = auth.onAuthStateChanged(next => { if (next !== user) cancel(); }, cancel);
    window.addEventListener('pagehide', cancel, { once: true });
    window.addEventListener('blur', cancel, { once: true });
    document.addEventListener('visibilitychange', changed);
    if (!await checkTemporaryPermit(controller.signal) || auth.currentUser !== user || !routeIsFocused()) return empty();
    return await runCore({
      uid: user.uid, email: user.email!, apiKey: app.options.apiKey, projectId: PROJECT,
      current: () => auth.currentUser === user && ownerEligible(user), focused: routeIsFocused,
      token: () => user.getIdTokenResult(false), fetchImpl: window.fetch.bind(window), signal: controller.signal,
    });
  } catch { return empty(); } finally {
    clearTimeout(timeout); unsubscribe?.(); controller.abort();
    window.removeEventListener('pagehide', cancel);
    window.removeEventListener('blur', cancel);
    document.removeEventListener('visibilitychange', changed);
  }
}
/** Synthetic test seam only. No global fetch fallback, no production mounting. */
export function createOwnerSelfDiagnosticFixture(ports: Ports) {
  if (ports.fetchImpl === globalThis.fetch) throw reject();
  return (trustedClick: boolean, owner: boolean) =>
    trustedClick === true && owner === true ? runCore(ports) : Promise.resolve(empty());
}
