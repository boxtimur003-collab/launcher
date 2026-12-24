import { conversationVisible } from '../../shared/contextMenu';
import { withTimeout } from './connection';
/** Аккаунт, друзья и статус «в сети». Живёт всё время, пока открыт лаунчер. */
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  GoogleAuthProvider,
  signInWithCredential,
  signOut,
} from 'firebase/auth';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type QueryDocumentSnapshot,
  type Timestamp,
} from 'firebase/firestore';
import { onDisconnect, onValue, ref, remove, set } from 'firebase/database';
import { auth, db, rtdb } from './firebase';
import {
  cleanMessage,
  friendshipId,
  isUnread,
  sortMessages,
  toFriendship,
  type ChatMessage,
  type Friendship,
  type Presence,
} from './model';
import { socialError } from './errors';
import { cleanAbout, isValidAvatar } from './avatars';
import { playPing } from './ringtone';
import { buildStatus } from '../../shared/activity';
import { parseWorldChatInvite, type WorldChatInvite } from '../../shared/invite';
import { buildSummary, parseBuildManifest, type BuildManifest } from '../../shared/buildManifest';
import { useLauncher } from '../store';

interface Social {
  status: 'loading' | 'signedOut' | 'needName' | 'profileError' | 'ready';
  uid: string | null;
  name: string;
  friends: Friendship[];
  presence: Record<string, Presence>;
  error: string;
  /** Друг, чей чат открыт сейчас (ID дружбы). */
  activeChat: string | null;
  setActiveChat(id: string | null): void;
  /** Сообщения открытого чата. */
  messages: ChatMessage[];
  /** Сообщений в кэше нет и сервер ещё не ответил: показываем заглушки. */
  messagesLoading: boolean;
  /** Время последнего сообщения, которое собеседник уже прочитал (для двух галочек). */
  peerRead: number;
  peerTyping: boolean;
  /** Сообщаем собеседнику, что мы печатаем; false — перестали. */
  typing(on: boolean): void;
  /** ID дружб, где есть непрочитанное. */
  unread: Set<string>;
  /** Последнее сообщение каждого чата (ID дружбы → сообщение). */
  last: Record<string, ChatMessage>;
  send(f: Friendship, text: string, reply?: ChatMessage['reply']): Promise<void>;
  sendBuild(f: Friendship, build: BuildManifest): Promise<void>;
  sendWorldInvite(f: Friendship, invite: WorldChatInvite): Promise<void>;
  editMessage(f: Friendship, id: string, text: string): Promise<void>;
  /** Ставит реакцию; та же реакция второй раз снимает её. */
  react(f: Friendship, m: ChatMessage, emoji: string): Promise<void>;
  deleteMessage(f: Friendship, id: string): Promise<void>;
  login(email: string, password: string): Promise<void>;
  register(email: string, password: string): Promise<void>;
  loginWithGoogle(): Promise<void>;
  resetPassword(email: string): Promise<void>;
  chooseName(name: string): Promise<void>;
  retryProfile(): void;
  /** Аватар и «о себе» в карточке профиля. */
  saveProfile(p: { avatar: string; about: string }): Promise<void>;
  logout(): Promise<void>;
  addFriend(name: string): Promise<void>;
  accept(f: Friendship): Promise<void>;
  remove(f: Friendship): Promise<void>;
}

const Ctx = createContext<Social | null>(null);

type ChatDoc = {
  from: string;
  text: string;
  at: Timestamp | null;
  build?: string;
  worldInvite?: unknown;
  reply?: ChatMessage['reply'];
  edited?: boolean;
  reactions?: Record<string, string>;
};

function toMessage(d: QueryDocumentSnapshot): ChatMessage {
  const data = d.data({ serverTimestamps: 'estimate' }) as ChatDoc;
  const build = parseBuildManifest(data.build);
  const worldInvite=parseWorldChatInvite(data.worldInvite);
  return {
    id: d.id,
    from: data.from,
    text: data.text,
    at: data.at?.toMillis() ?? Date.now(),
    pending: d.metadata.hasPendingWrites,
    ...(build ? { build } : {}),
    ...(worldInvite ? { worldInvite } : {}),
    ...(data.reply ? { reply: data.reply } : {}),
    ...(data.edited ? { edited: true } : {}),
    ...(data.reactions ? { reactions: data.reactions } : {}),
  };
}

const CACHE_KEEP = 80;
function loadCached(uid: string, chat: string): ChatMessage[] {
  try {
    return JSON.parse(localStorage.getItem(`timor.msgs.${uid}.${chat}`) ?? '[]') as ChatMessage[];
  } catch {
    return [];
  }
}
function saveCached(uid: string, chat: string, list: ChatMessage[]): void {
  try {
    const keep = list.filter((m) => !m.pending).slice(-CACHE_KEEP);
    localStorage.setItem(`timor.msgs.${uid}.${chat}`, JSON.stringify(keep));
  } catch {
    /* память переполнена: кэш необязателен */
  }
}

let typingTimer = 0;
let typingSent = 0;
function sendTyping(uid: string, chat: string, on: boolean): void {
  const mine = ref(rtdb, `typing/${chat}/${uid}`);
  window.clearTimeout(typingTimer);
  if (!on) {
    typingSent = 0;
    void remove(mine).catch(() => undefined);
    return;
  }
  if (Date.now() - typingSent > 2500) {
    typingSent = Date.now();
    void set(mine, true).catch(() => undefined);
    void onDisconnect(mine).remove();
  }
  typingTimer = window.setTimeout(() => sendTyping(uid, chat, false), 4000);
}

function loadRead(uid: string): Record<string, number> {
  try {
    return JSON.parse(localStorage.getItem(`timor.chatRead.${uid}`) ?? '{}') as Record<
      string,
      number
    >;
  } catch {
    return {};
  }
}

export function useSocial(): Social {
  const v = useContext(Ctx);
  if (!v) throw new Error('useSocial вне SocialProvider');
  return v;
}

const EMPTY_CHAT:ChatMessage[]=[];
export function SocialProvider({ children }: { children: ReactNode }): JSX.Element {
  const L = useLauncher();
  const [uid, setUid] = useState<string | null>(null);
  const [status, setStatus] = useState<Social['status']>('loading');
  const [profileAttempt, setProfileAttempt] = useState(0);
  const [name, setName] = useState('');
  const [friends, setFriends] = useState<Friendship[]>([]);
  const [presence, setPresence] = useState<Record<string, Presence>>({});
  const [error, setError] = useState('');
  const [activeChat, setActiveChat] = useState<string | null>(null);
  const [messageState,setMessageState]=useState<{key:string;messages:ChatMessage[];loading:boolean}>({key:'',messages:EMPTY_CHAT,loading:false});
  const messageKey=uid&&activeChat&&status==='ready'?uid+'/'+activeChat:'';
  const messages=conversationVisible(messageState.key,messageKey)?messageState.messages:EMPTY_CHAT;
  const messagesLoading=Boolean(messageKey)&&(messageState.key!==messageKey||messageState.loading);
  const [peerRead, setPeerRead] = useState(0);
  const [peerTyping, setPeerTyping] = useState(false);
  const pushed = useRef<Record<string, number>>({});
  const [last, setLast] = useState<Record<string, ChatMessage>>({});
  const [readAt, setReadAt] = useState<Record<string, number>>({});
  const activeRef = useRef<string | null>(null);
  activeRef.current = activeChat;
  const friendsRef = useRef<Friendship[]>([]);
  friendsRef.current = friends;
  /** Идёт выход из аккаунта: статус «в сети» обратно не выставляем. */
  const leaving = useRef(false);

  // что публикуем для друзей: запущена ли игра и где игрок (меню, мир, сервер, мир по сети)
  const playing = L.instances.find((i) => L.running.has(i.id)) ?? null;
  const statusJson = JSON.stringify(
    buildStatus(
      playing,
      playing ? (L.activity[playing.id] ?? null) : null,
      L.settings?.shareActivity !== false,
    ),
  );

  useEffect(() => {
    let active = true;
    const off = onAuthStateChanged(auth, (user) => {
        leaving.current = false;
        setUid(user?.uid ?? null);
        setName('');
        setFriends([]);
        setError('');
        setActiveChat(null);
        setMessageState({key:'',messages:EMPTY_CHAT,loading:false});
        setLast({});
        setReadAt(user ? loadRead(user.uid) : {});
        if (!user) {
          setStatus('signedOut');
          return;
        }
        setStatus('loading');
        void withTimeout(getDoc(doc(db, 'users', user.uid)))
          .then((snap) => {
            if (!active || auth.currentUser?.uid !== user.uid) return;
            const n = (snap.data()?.['name'] as string | undefined) ?? '';
            setName(n);
            setStatus(n ? 'ready' : 'needName');
          })
          .catch((e) => {
            if (!active || auth.currentUser?.uid !== user.uid) return;
            setError(socialError(e));
            setStatus('profileError');
          });
    });
    return () => { active = false; off(); };
  }, [profileAttempt]);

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

  const hidden = L.settings?.ownerHidden === true;

  // свой статус; сервер сам удалит его, если лаунчер закрылся или пропала сеть
  useEffect(() => {
    if (!uid || status !== 'ready') return;
    const mine = ref(rtdb, `status/${uid}`);
    // скрытый режим создателя: статус не публикуем, друзья видят «не в сети»
    if (hidden) {
      void remove(mine).catch(() => undefined);
      return;
    }
    const want = JSON.parse(statusJson) as Record<string, string>;
    // один аккаунт на компьютере и телефоне: статус общий, главный в нём компьютер
    const secondary = 'secondary' in L;
    const fail = (e: unknown): void => setError(socialError(e));
    const offConnected = onValue(ref(rtdb, '.info/connected'), (snap) => {
      if (snap.val() !== true) return;
      void onDisconnect(mine)
        .remove()
        .then(() => (secondary ? undefined : set(mine, want)))
        .catch(fail);
    });
    // другое устройство отключилось и стёрло статус или перебило «играет» — ставим свой заново
    const offMine = onValue(
      mine,
      (snap) => {
        if (leaving.current) return;
        const now = snap.val() as { state?: string } | null;
        if (!now || (!secondary && want['state'] === 'playing' && now.state === 'online')) {
          void set(mine, want).catch(fail);
        }
      },
      fail,
    );
    return () => {
      offConnected();
      offMine();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uid, status, statusJson, hidden]);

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

  const chatKey = friends
    .filter((f) => f.state === 'friend')
    .map((f) => f.id)
    .join(',');

  // чат закрыт, если друга удалили
  useEffect(() => {
    if (activeChat && !chatKey.split(',').includes(activeChat)) setActiveChat(null);
  }, [activeChat, chatKey]);

  // последнее сообщение каждого чата: непрочитанное и уведомления
  useEffect(() => {
    setLast({});
    if (!uid || status !== 'ready' || !chatKey) return;
    const offs = chatKey.split(',').map((id) => {
      let first = true;
      return onSnapshot(
        query(collection(db, 'chats', id, 'messages'), orderBy('at', 'desc'), limit(1)),
        (snap) => {
          const wasFirst = first;
          first = false;
          const doc0 = snap.docs[0];
          if (!doc0) return;
          const m = toMessage(doc0);
          setLast((p) => ({ ...p, [id]: m }));
          if (wasFirst) return;
          const fresh = snap.docChanges().some((c) => c.type === 'added');
          const viewing = activeRef.current === id && document.hasFocus();
          if (!fresh || m.from === uid || m.pending || viewing) return;
          const who = friendsRef.current.find((f) => f.id === id)?.name ?? '?';
          L.toast('info', `${who}: ${m.text.slice(0, 80)}`);
          playPing();
          if (!document.hasFocus()) {
            void window.timor.window.attention().catch(() => undefined);
            try {
              new Notification(who, { body: m.text.slice(0, 120) });
            } catch {
              /* уведомления недоступны — остаётся плашка */
            }
          }
        },
        () => undefined,
      );
    });
    return () => offs.forEach((off) => off());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uid, status, chatKey]);

  // Кэш, подписки и рендер принадлежат строго текущему аккаунту и чату.
  useEffect(()=>{
    if(!uid||status!=='ready'||!activeChat)return;
    const key=uid+'/'+activeChat,cached=loadCached(uid,activeChat);
    let live=true;setMessageState({key,messages:cached,loading:cached.length===0});
    const off=onSnapshot(query(collection(db,'chats',activeChat,'messages'),orderBy('at','desc'),limit(150)),snap=>{
      if(!live)return;const list=sortMessages(snap.docs.map(toMessage));setMessageState({key,messages:list,loading:false});saveCached(uid,activeChat,list);
    },e=>{if(!live)return;setMessageState({key,messages:EMPTY_CHAT,loading:false});setError(socialError(e))});
    return()=>{live=false;off()};
  },[uid,status,activeChat]);

  // прочитанное синхронизируется между устройствами аккаунта
  useEffect(() => {
    if (!uid || status !== 'ready') return;
    return onValue(
      ref(rtdb, `userReads/${uid}`),
      (snap) => {
        const remote = (snap.val() ?? {}) as Record<string, unknown>;
        setReadAt((p) => {
          let next = p;
          for (const [chat, at] of Object.entries(remote)) {
            if (typeof at === 'number' && at > (p[chat] ?? 0)) next = { ...next, [chat]: at };
          }
          if (next !== p) {
            try {
              localStorage.setItem(`timor.chatRead.${uid}`, JSON.stringify(next));
            } catch {
              /* хранилище недоступно */
            }
          }
          return next;
        });
      },
      () => undefined,
    );
  }, [uid, status]);

  // прочитанное и «печатает» у собеседника в открытом чате
  const peerUid = friends.find((f) => f.id === activeChat)?.otherUid;
  useEffect(() => {
    setPeerRead(0);
    setPeerTyping(false);
    if (!uid || status !== 'ready' || !activeChat || !peerUid) return;
    const off1 = onValue(ref(rtdb, `userReads/${peerUid}/${activeChat}`), (s2) => setPeerRead(Number(s2.val() ?? 0)), () => undefined);
    const off2 = onValue(ref(rtdb, `typing/${activeChat}/${peerUid}`), (s2) => setPeerTyping(s2.val() === true), () => undefined);
    return () => {
      off1();
      off2();
    };
  }, [uid, status, activeChat, peerUid]);

  // открытый чат считается прочитанным
  const lastOpen = activeChat ? last[activeChat] : undefined;
  const newestOpen = messages.length ? messages[messages.length - 1]!.at : (lastOpen?.at ?? 0);
  useEffect(() => {
    if (!uid || !activeChat || !newestOpen) return;
    const push = (): void => {
      if (document.hidden || (pushed.current[activeChat] ?? 0) >= newestOpen) return;
      pushed.current[activeChat] = newestOpen;
      void set(ref(rtdb, `userReads/${uid}/${activeChat}`), newestOpen).catch(() => undefined);
    };
    push();
    document.addEventListener('visibilitychange', push);
    setReadAt((p) => {
      if ((p[activeChat] ?? 0) >= newestOpen) return p;
      const next = { ...p, [activeChat]: newestOpen };
      try {
        localStorage.setItem(`timor.chatRead.${uid}`, JSON.stringify(next));
      } catch {
        /* хранилище недоступно — прочитанное забудется после перезапуска */
      }
      return next;
    });
    return () => document.removeEventListener('visibilitychange', push);
  }, [uid, activeChat, newestOpen]);

  const unread = useMemo(
    () =>
      new Set(
        Object.entries(last)
          .filter(([id, m]) => id !== activeChat && isUnread(m, uid ?? '', readAt[id] ?? 0))
          .map(([id]) => id),
      ),
    [last, readAt, uid, activeChat],
  );

  const value = useMemo<Social>(
    () => ({
      status,
      retryProfile: () => setProfileAttempt(n => n + 1),
      uid,
      name,
      friends,
      presence,
      error,
      activeChat,
      setActiveChat,
      messages,
      messagesLoading,
      peerRead,
      peerTyping,
      typing: (on: boolean) => {
        if (uid && activeChat) sendTyping(uid, activeChat, on);
      },
      unread,
      last,
      async send(f, raw, reply) {
        const text = cleanMessage(raw);
        if (!uid || !text) return;
        await addDoc(collection(db, 'chats', f.id, 'messages'), {
          from: uid,
          text,
          at: serverTimestamp(),
          ...(reply ? { reply } : {}),
        });
      },
      async sendBuild(f, raw) {
        const build = parseBuildManifest(raw);
        if (!uid || f.state !== 'friend' || !build) throw new Error('Не удалось отправить сборку.');
        await addDoc(collection(db, 'chats', f.id, 'messages'), {
          from: uid, text: buildSummary(build), at: serverTimestamp(), build: JSON.stringify(build),
        });
      },
      async sendWorldInvite(f, raw) {
        const worldInvite=parseWorldChatInvite(raw);
        if (!uid || f.state!=='friend' || !worldInvite) throw new Error('Не удалось отправить приглашение.');
        await addDoc(collection(db,'chats',f.id,'messages'), {
          from:uid,text:`Приглашение в мир «${worldInvite.world}». Откройте Timor Launcher (EXE).`,
          at:serverTimestamp(),worldInvite,
        });
      },
      async editMessage(f, id, raw) {
        const text = cleanMessage(raw);
        if (!text) return;
        await updateDoc(doc(db, 'chats', f.id, 'messages', id), { text, edited: true });
      },
      async react(f, m, emoji) {
        if (!uid) return;
        const next = { ...(m.reactions ?? {}) };
        if (next[uid] === emoji) delete next[uid];
        else next[uid] = emoji;
        await updateDoc(doc(db, 'chats', f.id, 'messages', m.id), { reactions: next });
      },
      async deleteMessage(f, id) {
        await deleteDoc(doc(db, 'chats', f.id, 'messages', id));
      },
      async login(email, password) {
        await signInWithEmailAndPassword(auth, email.trim(), password);
      },
      async loginWithGoogle() {
        const t = await window.timor.auth.google();
        await signInWithCredential(auth, GoogleAuthProvider.credential(t.idToken, t.accessToken));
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
        if ((await withTimeout(getDoc(doc(db, 'usernames', lower)))).exists()) {
          throw new Error('Этот ник уже занят.');
        }
        const batch = writeBatch(db);
        batch.set(doc(db, 'usernames', lower), { uid });
        batch.set(doc(db, 'users', uid), { name: nick, lower }, { merge: true });
        await withTimeout(batch.commit());
        setName(nick);
        setError('');
        setStatus('ready');
      },
      async saveProfile(p) {
        if (!uid) return;
        if (!isValidAvatar(p.avatar)) throw new Error('Этот аватар не подходит.');
        await withTimeout(
          updateDoc(doc(db, 'users', uid), { avatar: p.avatar, about: cleanAbout(p.about) }),
        );
      },
      async logout() {
        leaving.current = true;
        if (uid) await withTimeout(remove(ref(rtdb, `status/${uid}`))).catch(() => undefined);
        await signOut(auth).catch((e: unknown) => {
          leaving.current = false;
          throw e;
        });
      },
      async addFriend(raw) {
        if (!uid) return;
        const taken = await withTimeout(
          getDoc(doc(db, 'usernames', raw.trim().toLowerCase() || '-')),
        );
        const other = taken.data()?.['uid'] as string | undefined;
        if (!other) throw new Error('Пользователь с таким ником не найден.');
        if (other === uid) throw new Error('Это ваш собственный ник.');
        if (friends.some((f) => f.otherUid === other)) {
          throw new Error('Он уже в списке друзей или заявок.');
        }
        const theirName = (await withTimeout(getDoc(doc(db, 'users', other)))).data()?.[
          'name'
        ] as string;
        await setDoc(doc(db, 'friendships', friendshipId(uid, other)), {
          users: [uid, other].sort(),
          from: uid,
          status: 'pending',
          names: { [uid]: name, [other]: theirName },
        });
      },
      async accept(f) {
        await withTimeout(updateDoc(doc(db, 'friendships', f.id), { status: 'accepted' }));
      },
      async remove(f) {
        await deleteDoc(doc(db, 'friendships', f.id));
      },
    }),
    [status, name, friends, presence, error, uid, activeChat, messages, messagesLoading, peerRead, peerTyping, unread, last],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
