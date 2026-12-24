import {
  doc,
  getDocFromServer,
  onSnapshot,
  runTransaction,
  serverTimestamp,
} from 'firebase/firestore';
import { db } from './firebase';
import { parsePeerSignal, type PeerSignal } from '../../shared/peerBuildSignal';
const session = (to: string) => doc(db, 'localBuildTransfers', to);
const lock = (uid: string) => doc(db, 'localBuildLocks', uid);
const rate = (uid: string) => doc(db, 'localBuildRate', uid);
const lockData = (s: PeerSignal) => ({ id: s.id, from: s.from, to: s.to, expiresAt: s.expiresAt });
const same = (a: PeerSignal | null, b: PeerSignal) =>
  a?.id === b.id &&
  a.from === b.from &&
  a.to === b.to &&
  a.fingerprint === b.fingerprint &&
  a.issuedAt === b.issuedAt;
export async function publishPeerOffer(s: PeerSignal) {
  await runTransaction(db, async (t) => {
    const l = await t.get(lock(s.from));
    if (l.exists() && Number(l.data().expiresAt) > Date.now())
      throw new Error('Другой обмен уже выполняется');
    t.set(lock(s.from), lockData(s));
    t.set(rate(s.from), { id: s.id, to: s.to, at: serverTimestamp() });
    t.set(session(s.to), s);
  });
}
export async function publishPeerAnswer(s: PeerSignal, answerSdp: string) {
  await runTransaction(db, async (t) => {
    const [snapshot, l] = await Promise.all([t.get(session(s.to)), t.get(lock(s.to))]);
    const current = parsePeerSignal(snapshot.data());
    if (
      !same(current, s) ||
      current?.state !== 'offered' ||
      (l.exists() && Number(l.data().expiresAt) > Date.now())
    )
      throw new Error('Предложение уже недоступно');
    t.set(lock(s.to), lockData(s));
    t.update(session(s.to), { state: 'connecting', answerSdp });
  });
}
export async function removePeerSession(s: PeerSignal, uid: string) {
  await runTransaction(db, async (t) => {
    const [snapshot, l] = await Promise.all([t.get(session(s.to)), t.get(lock(uid))]);
    const d = snapshot.data();
    if (d?.id === s.id && d?.fingerprint === s.fingerprint && d?.issuedAt === s.issuedAt)
      t.delete(session(s.to));
    if (l.exists() && l.data().id === s.id && l.data().expiresAt === s.expiresAt)
      t.delete(lock(uid));
  });
}
export function watchPeerSession(
  s: PeerSignal,
  onChange: (s: PeerSignal) => void,
  onFailure: (err: Error) => void,
): () => void {
  let closed = false,
    seen = false,
    busy = false;
  const fail = (err: unknown) => {
    if (!closed) onFailure(err instanceof Error ? err : new Error('Связь обмена потеряна'));
  };
  const inspect = (d: unknown) => {
    const value = parsePeerSignal(d);
    if (!same(value, s) || !value) fail(new Error('Предложение отозвано'));
    else onChange(value);
  };
  const stop = onSnapshot(
    session(s.to),
    { includeMetadataChanges: true },
    (snap) => {
      if (snap.metadata.hasPendingWrites) return;
      if (snap.metadata.fromCache) {
        if (seen) fail(new Error('Связь с сервером потеряна'));
        return;
      }
      seen = true;
      inspect(snap.data());
    },
    fail,
  );
  const timer = setInterval(() => {
    if (closed || busy) return;
    busy = true;
    let timeout: ReturnType<typeof setTimeout>;
    const deadline = new Promise<never>((_, reject) => {
      timeout = setTimeout(() => reject(new Error('Проверка обмена недоступна')), 8000);
    });
    void Promise.race([getDocFromServer(session(s.to)), deadline])
      .then((snap) => {
        if (!closed) inspect(snap.data());
      }, fail)
      .finally(() => {
        clearTimeout(timeout);
        busy = false;
      });
  }, 10000);
  return () => {
    closed = true;
    stop();
    clearInterval(timer);
  };
}
