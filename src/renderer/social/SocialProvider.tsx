/** Аккаунт, друзья и статус «в сети». Живёт всё время, пока открыт лаунчер. */
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  query,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { onDisconnect, onValue, ref, remove, set } from 'firebase/database';
import { auth, db, rtdb } from './firebase';
import { friendshipId, toFriendship, type Friendship, type Presence } from './model';
import { socialError } from './errors';
import { useLauncher } from '../store';

interface Social {
  status: 'loading' | 'signedOut' | 'needName' | 'ready';
  name: string;
  friends: Friendship[];
  presence: Record<string, Presence>;
  error: string;
  login(email: string, password: string): Promise<void>;
  register(email: string, password: string): Promise<void>;
  resetPassword(email: string): Promise<void>;
  chooseName(name: string): Promise<void>;
  logout(): Promise<void>;
  addFriend(name: string): Promise<void>;
  accept(f: Friendship): Promise<void>;
  remove(f: Friendship): Promise<void>;
}

const Ctx = createContext<Social | null>(null);

export function useSocial(): Social {
  const v = useContext(Ctx);
  if (!v) throw new Error('useSocial вне SocialProvider');
  return v;
}

export function SocialProvider({ children }: { children: ReactNode }): JSX.Element {
  const L = useLauncher();
  const [uid, setUid] = useState<string | null>(null);
  const [status, setStatus] = useState<Social['status']>('loading');
  const [name, setName] = useState('');
  const [friends, setFriends] = useState<Friendship[]>([]);
  const [presence, setPresence] = useState<Record<string, Presence>>({});
  const [error, setError] = useState('');

  const game = L.instances.find((i) => L.running.has(i.id))?.name ?? null;

  useEffect(
    () =>
      onAuthStateChanged(auth, (user) => {
        setUid(user?.uid ?? null);
        setName('');
        setFriends([]);
        setError('');
        if (!user) {
          setStatus('signedOut');
          return;
        }
        setStatus('loading');
        getDoc(doc(db, 'users', user.uid))
          .then((snap) => {
            if (auth.currentUser?.uid !== user.uid) return;
            const n = (snap.data()?.['name'] as string | undefined) ?? '';
            setName(n);
            setStatus(n ? 'ready' : 'needName');
          })
          .catch((e) => {
            setError(socialError(e));
            setStatus('needName');
          });
      }),
    [],
  );

  // список друзей и заявок
  useEffect(() => {
    if (!uid || status !== 'ready') return;
    return onSnapshot(
      query(collection(db, 'friendships'), where('users', 'array-contains', uid)),
      (snap) => {
        const list = snap.docs.map((d) =>
          toFriendship(d.id, d.data() as Parameters<typeof toFriendship>[1], uid),
        );
        setFriends(list.sort((a, b) => a.name.localeCompare(b.name)));
      },
      (e) => setError(socialError(e)),
    );
  }, [uid, status]);

  // свой статус; сервер сам удалит его, если лаунчер закрылся или пропала сеть
  useEffect(() => {
    if (!uid || status !== 'ready') return;
    const mine = ref(rtdb, `status/${uid}`);
    return onValue(ref(rtdb, '.info/connected'), (snap) => {
      if (snap.val() !== true) return;
      void onDisconnect(mine)
        .remove()
        .then(() =>
          set(mine, game ? { state: 'playing', game: game.slice(0, 80) } : { state: 'online' }),
        )
        .catch((e) => setError(socialError(e)));
    });
  }, [uid, status, game]);

  const friendKey = friends
    .filter((f) => f.state === 'friend')
    .map((f) => f.otherUid)
    .join(',');

  // кому виден мой статус и чьи статусы смотрю я
  useEffect(() => {
    setPresence({});
    if (!uid || status !== 'ready') return;
    const ids = friendKey ? friendKey.split(',') : [];
    const allow = Object.fromEntries(ids.map((id) => [id, true]));
    void set(ref(rtdb, `allow/${uid}`), allow).catch((e) => setError(socialError(e)));

    const offs = new Map<string, () => void>();
    const timers: number[] = [];
    let closed = false;
    const watch = (id: string): void => {
      if (closed) return;
      offs.set(
        id,
        onValue(
          ref(rtdb, `status/${id}`),
          (s) =>
            setPresence((p) => {
              const next = { ...p };
              const value = s.val() as Presence | null;
              if (value) next[id] = value;
              else delete next[id];
              return next;
            }),
          // друг ещё не открывал лаунчер после добавления — пробуем позже
          () => timers.push(window.setTimeout(() => watch(id), 20_000)),
        ),
      );
    };
    ids.forEach(watch);
    return () => {
      closed = true;
      timers.forEach((t) => window.clearTimeout(t));
      offs.forEach((off) => off());
    };
  }, [uid, status, friendKey]);

  const value = useMemo<Social>(
    () => ({
      status,
      name,
      friends,
      presence,
      error,
      async login(email, password) {
        await signInWithEmailAndPassword(auth, email.trim(), password);
      },
      async register(email, password) {
        await createUserWithEmailAndPassword(auth, email.trim(), password);
      },
      async resetPassword(email) {
        await sendPasswordResetEmail(auth, email.trim());
      },
      async chooseName(raw) {
        const nick = raw.trim();
        if (!uid) return;
        if (!/^[A-Za-z0-9_]{3,16}$/.test(nick)) {
          throw new Error('Ник: 3–16 символов, латиница, цифры и «_».');
        }
        const lower = nick.toLowerCase();
        if ((await getDoc(doc(db, 'usernames', lower))).exists()) {
          throw new Error('Этот ник уже занят.');
        }
        const batch = writeBatch(db);
        batch.set(doc(db, 'usernames', lower), { uid });
        batch.set(doc(db, 'users', uid), { name: nick, lower });
        await batch.commit();
        setName(nick);
        setError('');
        setStatus('ready');
      },
      async logout() {
        if (uid) await remove(ref(rtdb, `status/${uid}`)).catch(() => undefined);
        await signOut(auth);
      },
      async addFriend(raw) {
        if (!uid) return;
        const taken = await getDoc(doc(db, 'usernames', raw.trim().toLowerCase() || '-'));
        const other = taken.data()?.['uid'] as string | undefined;
        if (!other) throw new Error('Пользователь с таким ником не найден.');
        if (other === uid) throw new Error('Это ваш собственный ник.');
        if (friends.some((f) => f.otherUid === other)) {
          throw new Error('Он уже в списке друзей или заявок.');
        }
        const theirName = (await getDoc(doc(db, 'users', other))).data()?.['name'] as string;
        await setDoc(doc(db, 'friendships', friendshipId(uid, other)), {
          users: [uid, other].sort(),
          from: uid,
          status: 'pending',
          names: { [uid]: name, [other]: theirName },
        });
      },
      async accept(f) {
        await updateDoc(doc(db, 'friendships', f.id), { status: 'accepted' });
      },
      async remove(f) {
        await deleteDoc(doc(db, 'friendships', f.id));
      },
    }),
    [status, name, friends, presence, error, uid],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
