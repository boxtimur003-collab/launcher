/** Dormant browser-only, scoped guidance transport. Never forwards tokens into
 * native code; cannot invoke OS operations or existing launcher IPC. */
import { onAuthStateChanged } from 'firebase/auth';
import { auth } from './firebase';
import { GuidanceClient, type GuidanceLease } from './helpGuidance';
export const ENABLE_OWN_LAUNCHER_GUIDANCE = false;
const URL = 'https://europe-west1-launcher-timor.cloudfunctions.net/helpBroker';
const MAX = 16 * 1024;
let active: GuidanceClient | null = null,
  invalidator: (() => void) | null = null;
export function stopOwnGuidanceBeforeAuthChange() {
  invalidator?.();
  invalidator = null;
  active?.close();
  active = null;
}
export async function connectOwnGuidance(uid: string): Promise<GuidanceClient | null> {
  if (!ENABLE_OWN_LAUNCHER_GUIDANCE) return null;
  stopOwnGuidanceBeforeAuthChange();
  const user = auth.currentUser;
  if (!user || user.uid !== uid) return null;
  const epoch = crypto.randomUUID(),
    listeners = new Set<() => void>();
  let closed = false;
  const controllers = new Set<AbortController>();
  const close = () => {
    if (closed) return;
    closed = true;
    off();
    for (const c of controllers) c.abort();
    controllers.clear();
    for (const fn of listeners) fn();
    listeners.clear();
  };
  const off = onAuthStateChanged(auth, (u) => {
    if (u !== user) close();
  });
  invalidator = close;
  const lease: GuidanceLease = {
    current: () => (!closed && auth.currentUser === user ? { uid, epoch } : null),
    subscribe(fn) {
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
      };
    },
  };
  try {
    const c = await GuidanceClient.connect(lease, async (data) => {
      const controller = new AbortController();
      controllers.add(controller);
      const timer = setTimeout(() => controller.abort(), 3000);
      let abort!: () => void;
      const aborted = new Promise<never>((_r, reject) => {
        abort = () => reject(Error('guidance transport aborted'));
        controller.signal.addEventListener('abort', abort, { once: true });
      });
      try {
        const body = JSON.stringify({ data });
        if (body.length > 4096 || !lease.current()) throw Error('guidance unavailable');
        const token = await Promise.race([user.getIdToken(), aborted]);
        if (!lease.current() || controller.signal.aborted) throw Error('account changed');
        const result = await fetch(URL, {
          method: 'POST',
          redirect: 'error',
          credentials: 'omit',
          cache: 'no-store',
          headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
          body,
          signal: controller.signal,
        });
        if (
          !result.ok ||
          result.redirected ||
          result.url !== URL ||
          !/^application\/json(?:;|$)/i.test(result.headers.get('content-type') ?? '')
        )
          throw Error('guidance endpoint refused');
        const reader = result.body?.getReader();
        if (!reader) throw Error('empty guidance response');
        let n = 0;
        const chunks: Uint8Array[] = [];
        try {
          for (;;) {
            const { done, value } = await reader.read();
            if (done) break;
            n += value.length;
            if (n > MAX) throw Error('guidance response too large');
            chunks.push(value);
          }
        } finally {
          await reader.cancel().catch(() => undefined);
          reader.releaseLock();
        }
        const joined = new Uint8Array(n);
        let cursor = 0;
        for (const chunk of chunks) {
          joined.set(chunk, cursor);
          cursor += chunk.length;
        }
        const parsed = JSON.parse(new TextDecoder().decode(joined));
        if (
          !lease.current() ||
          controller.signal.aborted ||
          !parsed ||
          parsed.error ||
          !Object.hasOwn(parsed, 'result')
        )
          throw Error('guidance rejected');
        return parsed.result;
      } finally {
        clearTimeout(timer);
        controller.signal.removeEventListener('abort', abort);
        controllers.delete(controller);
      }
    });
    if (!lease.current()) {
      c.close();
      return null;
    }
    active = c;
    return c;
  } catch {
    close();
    return null;
  }
}
