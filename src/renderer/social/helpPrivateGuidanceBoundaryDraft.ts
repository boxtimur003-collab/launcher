/** Dormant account-bound product adapter for the explicit private dialect.
 * Not mounted/imported by the active app or legacy help boundary. No real
 * Firebase initialization, origin pin, route or owner enrollment. */
import type { Auth, User, IdTokenResult } from 'firebase/auth';
import type { GuidanceAuth, GuidanceClient } from './helpGuidance';
import type { GuidanceTokenSource } from './helpHostVdsTransport';
import { connectPrivateHostVdsGuidance, connectPrivateHostVdsGuidanceFixture } from './helpPrivateTransportDraft';
export const ENABLE_PRIVATE_OWN_GUIDANCE_BOUNDARY = false;
const PROJECT = 'launcher-timor';
const id = (v: unknown): v is string => typeof v === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(v);
const time = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v > 0 && v <= Math.floor(Number.MAX_SAFE_INTEGER / 1000);
const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const same = (a: GuidanceAuth | null, b: GuidanceAuth) => !!a && a.uid === b.uid && a.epoch === b.epoch;
type Account = Pick<User, 'uid' | 'email' | 'emailVerified' | 'providerData'> & {
  getIdTokenResult(forceRefresh?: boolean): Promise<IdTokenResult>;
};
type AccountPort = {
  current(): Account | null;
  subscribe(change: () => void, error: () => void): () => void;
};
type Connection = { client: GuidanceClient; close(): void };
type Connector = (source: GuidanceTokenSource) => Promise<Connection | null>;
type Session = {
  source: GuidanceTokenSource;
  close(): void;
  attach(connection: Connection): boolean;
};
export type PrivateOwnGuidanceBoundary = Readonly<{
  connect(uid: string): Promise<GuidanceClient | null>;
  stopBeforeAuthChange(): void;
  active(): GuidanceClient | null;
}>;
function eligible(user: Account): boolean {
  return id(user.uid) && user.emailVerified === true && typeof user.email === 'string' &&
    user.email.length > 0 && user.providerData.some(p => ['google.com', 'password'].includes(p.providerId));
}
function currentToken(user: Account, t: IdTokenResult): string | null {
  const c = t.claims, now = Date.now(), provider = t.signInProvider, fb = c.firebase;
  // UX-only guard: actual current certificate, immutable owner pin and
  // both-live authority are independently verified by the private server.
  if (!eligible(user) || !record(c) || c.sub !== user.uid ||
    (Object.hasOwn(c, 'user_id') && c.user_id !== user.uid) ||
    (Object.hasOwn(c, 'uid') && c.uid !== user.uid) ||
    c.aud !== PROJECT || c.iss !== 'https://securetoken.google.com/' + PROJECT ||
    c.email !== user.email || c.email_verified !== true ||
    (Object.hasOwn(c, 'timorWorker') && c.timorWorker !== false) ||
    !['google.com', 'password'].includes(provider ?? '') ||
    !user.providerData.some(p => p.providerId === provider) ||
    !record(fb) || fb.sign_in_provider !== provider || Object.hasOwn(fb, 'tenant') ||
    !time(c.auth_time) || !time(c.iat) || !time(c.exp) || c.auth_time > c.iat ||
    c.iat * 1000 > now || now - c.auth_time * 1000 >= 900000 ||
    c.exp <= c.iat || c.exp - c.iat > 3600 || c.exp * 1000 <= now ||
    typeof t.token !== 'string' || t.token.length > 8192 ||
    !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(t.token)) return null;
  return t.token;
}
function makeSession(port: AccountPort, user: Account): Session | null {
  if (port.current() !== user || !eligible(user)) return null;
  const expected = Object.freeze({ uid: user.uid, epoch: crypto.randomUUID() });
  const listeners = new Set<() => void>();
  let closed = false, off: (() => void) | null = null, connection: Connection | null = null;
  const current = () => {
    try { return !closed && port.current() === user && eligible(user) ? expected : null; }
    catch { return null; }
  };
  const close = () => {
    if (closed) return;
    closed = true;
    const unsub = off; off = null;
    try { unsub?.(); } catch { /* local stop remains terminal */ }
    // Both actual client and transport receive synchronous local revocation
    // before any async operation or new account can obtain a token.
    for (const fn of listeners) { try { fn(); } catch { /* terminal */ } }
    listeners.clear();
    const c = connection; connection = null;
    try { c?.close(); } catch { /* terminal */ }
  };
  const source: GuidanceTokenSource = {
    current,
    subscribe(fn) {
      if (!current()) { fn(); return () => undefined; }
      listeners.add(fn); return () => { listeners.delete(fn); };
    },
    async token(auth, signal, ownerEnrollment) {
      try {
        // This product boundary is for already-enrolled semantic guidance,
        // never enrollment. No force refresh or new sign-in prompt.
        if (ownerEnrollment || signal.aborted || !same(current(), auth)) return null;
        const token = await user.getIdTokenResult(false);
        if (signal.aborted || !same(current(), auth)) return null;
        return currentToken(user, token);
      } catch { return null; }
    },
  };
  try { off = port.subscribe(() => { if (!current()) close(); }, close); }
  catch { close(); return null; }
  if (!current()) {
    // subscribe may synchronously invalidate before returning unsubscribe.
    const unsub = off; off = null; try { unsub?.(); } catch { /* terminal */ }
    close(); return null;
  }
  return { source, close, attach(c) {
    if (!current() || connection) { c.close(); return false; }
    connection = c; return true;
  }};
}
function makeBoundary(port: AccountPort, connector: Connector): PrivateOwnGuidanceBoundary {
  let session: Session | null = null, active: GuidanceClient | null = null;
  const stopBeforeAuthChange = () => {
    const s = session, c = active; session = null; active = null;
    s?.close(); c?.close();
  };
  return Object.freeze({
    async connect(uid: string) {
      stopBeforeAuthChange();
      let s: Session | null;
      try {
        const user = port.current();
        if (!user || user.uid !== uid || !eligible(user)) return null;
        s = makeSession(port, user);
      } catch { return null; }
      if (!s) return null;
      session = s;
      try {
        // Only the explicit private connector. Failure is terminal, never
        // a reason to fall back to the legacy HostVDS or Firebase callable.
        const c = await connector(s.source);
        if (!c) { if (session === s) stopBeforeAuthChange(); return null; }
        if (session !== s || !s.attach(c) || !s.source.current()) {
          c.close();
          if (session === s) stopBeforeAuthChange();
          return null;
        }
        active = c.client; return active;
      } catch {
        if (session === s) stopBeforeAuthChange();
        return null;
      }
    },
    stopBeforeAuthChange,
    active() {
      if (session && !session.source.current()) stopBeforeAuthChange();
      if (active && !active.view().identity.verified) stopBeforeAuthChange();
      return active;
    },
  });
}
/** Explicit future opt-in product adapter; false before any Auth access.
 * The current private transport production connector also returns null.
 * No product component calls this factory at present. */
export function createPrivateOwnGuidanceBoundary(auth: Auth): PrivateOwnGuidanceBoundary | null {
  if (!ENABLE_PRIVATE_OWN_GUIDANCE_BOUNDARY) return null;
  return makeBoundary({
    current: () => auth.currentUser,
    subscribe: (change, error) => auth.onAuthStateChanged(change, error),
  }, connectPrivateHostVdsGuidance);
}
/** Only synthetic injected transport to the tested .invalid endpoint. */
export function createPrivateOwnGuidanceBoundaryFixture(port: AccountPort, fetchImpl: typeof fetch) {
  return makeBoundary(port, source => connectPrivateHostVdsGuidanceFixture(source, fetchImpl));
}
