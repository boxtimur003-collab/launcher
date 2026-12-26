/** Dormant first-party HTTPS app boundary. Packaged file:/null origin is denied.
 * Never spoof Origin, forward renderer tokens to native IPC, or guess server host. */
import { onAuthStateChanged } from 'firebase/auth';
import { auth } from './firebase';
import { TURN_ADMIN_EMAIL } from '../../shared/turnConfig';
import { GuidanceClient, type GuidanceLease, type GuidanceAuth } from './helpGuidance';
import {
  HostVdsGuidanceTransport,
  type EnrollmentStart,
  type GuidanceTokenSource,
} from './helpHostVdsTransport';
export const ENABLE_OWN_LAUNCHER_GUIDANCE = false;
// Separate reviewed build-time hostname pins required before activation. No live
// hostname, env/user-provided redirect, or fallback Firebase callable endpoint.
const PINNED_HOSTVDS_ORIGIN: string | null = null;
const PINNED_FIRST_PARTY_APP_ORIGIN: string | null = null;
type Session = {
  uid: string;
  lease: GuidanceLease;
  transport: HostVdsGuidanceTransport;
  close(): void;
};
let confirming: Session | null = null;
let active: GuidanceClient | null = null,
  guidance: Session | null = null,
  enrollment: Session | null = null;
export function stopOwnGuidanceBeforeAuthChange() {
  const g = guidance,
    e = enrollment,
    c = active;
  guidance = null;
  enrollment = null;
  confirming = null;
  active = null;
  g?.close();
  e?.close();
  c?.close();
}
function makeSession(uid: string): Session | null {
  if (!ENABLE_OWN_LAUNCHER_GUIDANCE) return null;
  const user = auth.currentUser;
  if (!user || user.uid !== uid) return null;
  const epoch = crypto.randomUUID(),
    listeners = new Set<() => void>();
  let closed = false,
    off: (() => void) | null = null,
    transport: HostVdsGuidanceTransport | null = null;
  const current = () => (!closed && auth.currentUser === user ? { uid, epoch } : null);
  const close = () => {
    if (closed) return;
    closed = true;
    const unsub = off;
    off = null;
    try {
      unsub?.();
    } catch {
      /* local revocation still closes transport */
    }
    transport?.close();
    for (const fn of listeners) {
      try {
        fn();
      } catch {
        /* local revocation is terminal */
      }
    }
    listeners.clear();
  };
  const same = (expected: GuidanceAuth) => {
    const a = current();
    return !!a && a.uid === expected.uid && a.epoch === expected.epoch;
  };
  const source: GuidanceTokenSource = {
    current,
    subscribe(fn) {
      if (!current()) {
        fn();
        return () => undefined;
      }
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
      };
    },
    async token(expected, signal, ownerEnrollment) {
      if (!same(expected) || signal.aborted) return null;
      const t = await user.getIdTokenResult();
      if (!same(expected) || signal.aborted) return null;
      const authTime = Date.parse(t.authTime),
        now = Date.now(),
        claims = t.claims,
        provider = t.signInProvider;
      if (
        claims.sub !== uid ||
        claims.email_verified !== true ||
        claims.timorWorker === true ||
        !Number.isFinite(authTime) ||
        authTime > now ||
        now - authTime > (ownerEnrollment ? 300000 : 900000) ||
        !['google.com', 'password'].includes(provider ?? '')
      )
        return null;
      // UX-only preflight; server independently verifies exact pin/Google subject,
      // current token revocation and both deletion markers. No UID supplied to enrollment.
      if (
        ownerEnrollment &&
        (provider !== 'google.com' ||
          claims.email !== TURN_ADMIN_EMAIL ||
          user.email !== TURN_ADMIN_EMAIL ||
          !user.emailVerified)
      )
        return null;
      return t.token;
    },
  };
  transport = HostVdsGuidanceTransport.create(
    {
      apiOrigin: PINNED_HOSTVDS_ORIGIN,
      appOrigin: PINNED_FIRST_PARTY_APP_ORIGIN,
      actualOrigin: location.origin,
      secureContext: isSecureContext,
    },
    source,
  );
  if (!transport) return null;
  off = onAuthStateChanged(auth, (u) => {
    if (u !== user) close();
  });
  if (!current()) {
    close();
    return null;
  }
  return { uid, lease: source, transport, close };
}
export async function connectOwnGuidance(uid: string): Promise<GuidanceClient | null> {
  if (!ENABLE_OWN_LAUNCHER_GUIDANCE) return null;
  guidance?.close();
  active?.close();
  active = null;
  const s = makeSession(uid);
  guidance = s;
  if (!s) return null;
  try {
    const c = await GuidanceClient.connect(s.lease, s.transport.call);
    if (guidance !== s || !s.lease.current()) {
      c.close();
      s.close();
      return null;
    }
    active = c;
    return c;
  } catch {
    s.close();
    if (guidance === s) guidance = null;
    return null;
  }
}
/** Future UI calls begin on distinct trusted owner click after official Google
 * reauthentication, then confirm only after a separate explicit gesture. No
 * automatic enrollment, no challenge disclosure, no automatic retry. */
export async function beginOwnGuidanceEnrollment(uid: string): Promise<EnrollmentStart | null> {
  if (!ENABLE_OWN_LAUNCHER_GUIDANCE || confirming) return null;
  enrollment?.close();
  const s = makeSession(uid);
  enrollment = s;
  if (!s) return null;
  try {
    const r = await s.transport.beginOwnerEnrollment();
    if (enrollment !== s || !s.lease.current()) return null;
    if (r.status === 'already-enrolled') {
      s.close();
      enrollment = null;
    }
    return r;
  } catch {
    s.close();
    if (enrollment === s) enrollment = null;
    return null;
  }
}
export async function confirmOwnGuidanceEnrollment(
  uid: string,
): Promise<{ status: 'enrolled' } | null> {
  const s = enrollment;
  if (!ENABLE_OWN_LAUNCHER_GUIDANCE || !s || s.uid !== uid || !s.lease.current()) return null;
  if (confirming) return null;
  confirming = s; // remains reachable by synchronous logout invalidation until settled
  try {
    const r = await s.transport.confirmOwnerEnrollment();
    return enrollment === s && s.lease.current() ? r : null;
  } catch {
    return null;
  } finally {
    if (confirming === s) confirming = null;
    if (enrollment === s) enrollment = null;
    s.close();
  }
}
