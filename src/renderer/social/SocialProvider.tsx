import {stopOwnGuidanceBeforeAuthChange} from './helpGuidanceBoundary';
import {resetLocalAssistantAccount} from './localAssistantAccountBoundary';
import { watchDiagnosticLease } from '../../../web/assets/device-sessions.mjs';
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
import { onDisconnect, onValue, ref, remove, set, serverTimestamp as realtimeTimestamp } from 'firebase/database';
import { auth, db, rtdb } from './firebase';
import {resetLocalVpnAccountAccess} from './localVpnAccountBoundary';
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
import { PRESENCE_HEARTBEAT_MS, heartbeatDelay, readTimedPresence, safeSessionStart, sameVisiblePresence } from '../../shared/presenceTiming';
import { presenceNow, serverSessionStart, updatePresenceOffset } from './presenceClock';
import { buildSummary, parseBuildManifest, type BuildManifest } from '../../shared/buildManifest';
import { useLauncher } from '../store';

interface Social {
  status: 'loading' | 'signedOut' | 'needName' | 'profileError' | 'ready';
  uid: string | null;
  name: string;
  friends: Friendship[];
  presence: Record<string, Presence>;
  lastActive: Record<string, number>;
  diagnosticsEnabled: boolean;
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
  const [lastActive, setLastActive] = useState<Record<string, number>>({});
  const [diagGate,setDiagGate]=useState<{uid:string;enabled:boolean}|null>(null);
  const diagnosticsEnabled=status==='ready'&&!!uid&&diagGate?.uid===uid&&diagGate.enabled===true;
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

  // Desired content changes only when the game or its location/settings actually change.
  const playing = L.instances.find((i) => L.running.has(i.id)) ?? null;
  const activity = playing ? (L.activity[playing.id] ?? null) : null;
  const share = L.settings?.shareActivity !== false;
  const statusJson = JSON.stringify(buildStatus(playing, activity, share));
  const localSessionStart = share && playing ? activity?.startedAt : undefined;
  const wanted = useRef({ statusJson, localSessionStart });
  wanted.current = { statusJson, localSessionStart };
  const publishPresence = useRef<(() => void) | null>(null);
  useEffect(() => onValue(ref(rtdb, '.info/serverTimeOffset'), snapshot => {
    updatePresenceOffset(snapshot.val());
    publishPresence.current?.();
  }), []);
  useEffect(() => { publishPresence.current?.(); }, [statusJson, localSessionStart]);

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

  // Single connection subscription; changes publish immediately, one heartbeat after 25s.
  useEffect(() => {
    if (!uid || status !== 'ready') return;
    const mine = ref(rtdb, `status/${uid}`);
    if (hidden) { void remove(mine).catch(() => undefined); return; }
    // Mobile is secondary: never overwrite the desktop's current game.
    const secondary = 'secondary' in L;
    const fail = (e: unknown): void => setError(socialError(e));
    let closed = false, connected = false, pending = false;
    let latest: { state?: string } | null = null, lastKey = '', lastSent = -Infinity, timer = 0;
    let memo: { local: number; server: number } | null = null;
    const clear = (): void => window.clearTimeout(timer);
    const schedule = (ms = PRESENCE_HEARTBEAT_MS): void => {
      clear();
      if (!secondary && connected && !closed) timer = window.setTimeout(() => publish(), Math.max(50, ms));
    };
    const publish = (repair = false): void => {
      if (closed || !connected || leaving.current) return;
      if (secondary && (!repair || latest)) return;
      const desired = wanted.current;
      const payload = JSON.parse(desired.statusJson) as Record<string, string | number>;
      if (payload.state === 'playing' && payload.mc && payload.where && desired.localSessionStart !== undefined) {
        if (!memo || memo.local !== desired.localSessionStart) {
          const estimated = safeSessionStart(serverSessionStart(desired.localSessionStart), presenceNow());
          memo = estimated === undefined ? null : {local: desired.localSessionStart, server: estimated};
        }
        if (memo && safeSessionStart(memo.server, presenceNow()) !== undefined) payload.sessionStartedAt = memo.server;
      } else memo = null;
      const key = JSON.stringify(payload);
      const age = performance.now() - lastSent;
      if (pending && key === lastKey) { schedule(); return; }
      if (!repair && key === lastKey && age < PRESENCE_HEARTBEAT_MS) { schedule(PRESENCE_HEARTBEAT_MS - age); return; }
      lastKey = key; lastSent = performance.now(); pending = true;
      // Only a primary EXE publishes heartbeat/session timing. Legacy/secondary clients remain compatible.
      void set(mine, secondary ? payload : {...payload, heartbeatAt: realtimeTimestamp()})
        .catch(fail).finally(() => { pending = false; if (!closed && connected && !secondary) schedule(Math.max(50, PRESENCE_HEARTBEAT_MS - (performance.now() - lastSent))); });
      schedule();
    };
    publishPresence.current = () => publish();
    const offConnected = onValue(ref(rtdb, '.info/connected'), snap => {
      connected = false; clear();
      if (snap.val() !== true || closed) return;
      void onDisconnect(mine).remove().then(() => {
        if (closed) return;
        connected = true; lastKey = ''; lastSent = -Infinity;
        if (secondary) { if (!latest) publish(true); }
        else publish(true);
      }).catch(fail);
    });
    const offMine = onValue(mine, snap => {
      latest = snap.val() as {state?:string}|null;
      if (!connected || leaving.current || closed) return;
      const want = JSON.parse(wanted.current.statusJson) as {state?:string};
      if (!latest || (!secondary && want.state === 'playing' && latest.state === 'online')) publish(true);
    }, fail);
    return () => { closed = true; connected = false; clear(); publishPresence.current = null; offConnected(); offMine(); };
    // L is the stable platform distinction only; desired content stays in a ref.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uid, status, hidden]);

  const friendKey = friends
    .filter((f) => f.state === 'friend')
    .map((f) => f.otherUid)
    .sort()
    .join(',');

  // Default off until the exact account-deletion cleanup is deployed. Read only the rollout flag.
  useEffect(()=>{
    setDiagGate(null);if(!uid||status!=='ready')return;
    return watchDiagnosticLease((next,failed)=>onValue(ref(rtdb,'diagRollout'),snap=>next(snap.val()),failed),enabled=>setDiagGate({uid,enabled}));
  },[uid,status]);

  // Last active is independent of the connection/game status: calls may remain connected in the background.
  useEffect(()=>{
    setLastActive({});
    if(!diagnosticsEnabled||!uid||status!=='ready'||!friendKey)return;
    let active=true;
    const offs=friendKey.split(',').map(id=>onValue(ref(rtdb,`lastActive/${id}`),snap=>{
      if(!active)return;
      const at=snap.val();
      setLastActive(old=>{
        if(typeof at==='number'&&Number.isFinite(at))return {...old,[id]:at};
        const next={...old};delete next[id];return next;
      });
    },()=>{if(active)setLastActive(old=>{const next={...old};delete next[id];return next;});}));
    return()=>{active=false;offs.forEach(off=>off());};
  },[uid,status,friendKey,diagnosticsEnabled]);

  // Only accepted friends are subscribed. Expire heartbeats without global per-second ticks.
  useEffect(() => {
    setPresence({});
    if (!uid || status !== 'ready') return;
    const ids = friendKey ? friendKey.split(',') : [];
    const allow = Object.fromEntries(ids.map(id => [id, true]));
    void set(ref(rtdb, `allow/${uid}`), allow).catch(e => setError(socialError(e)));
    const offs = new Map<string, () => void>(), expiry = new Map<string, number>(), retry = new Map<string, number>();
    let closed = false;
    const clearExpiry = (id: string): void => { window.clearTimeout(expiry.get(id)); expiry.delete(id); };
    const drop = (id: string): void => {
      clearExpiry(id);
      if (closed) return;
      setPresence(p => { if (!p[id]) return p; const next = {...p}; delete next[id]; return next; });
    };
    const expire = (id: string, heartbeat: number): void => {
      clearExpiry(id);
      const delay = heartbeatDelay(heartbeat, presenceNow());
      if (delay === null) return;
      if (delay <= 0) { drop(id); return; }
      expiry.set(id, window.setTimeout(() => expire(id, heartbeat), delay));
    };
    const watch = (id: string): void => {
      if (closed) return;
      offs.get(id)?.();
      offs.set(id, onValue(ref(rtdb, `status/${id}`), snap => {
        if (closed) return;
        const value = readTimedPresence(snap.val(), presenceNow());
        if (!value) { drop(id); return; }
        clearExpiry(id);
        if (value.heartbeatAt !== undefined) expire(id, value.heartbeatAt);
        setPresence(p => sameVisiblePresence(p[id], value) ? p : {...p, [id]: value});
      }, () => {
        // Access revoked: immediately clear previously visible data (do not retain it while retrying).
        drop(id);
        if (!closed) retry.set(id, window.setTimeout(() => watch(id), 20_000));
      }));
    };
    ids.forEach(watch);
    return () => {
      closed = true;
      expiry.forEach(t => window.clearTimeout(t)); retry.forEach(t => window.clearTimeout(t)); offs.forEach(off => off());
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
      lastActive,
      diagnosticsEnabled,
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
        resetLocalVpnAccountAccess();
        stopOwnGuidanceBeforeAuthChange();
        leaving.current = true;
        await resetLocalAssistantAccount();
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
    [status, name, friends, presence, lastActive, diagnosticsEnabled, error, uid, activeChat, messages, messagesLoading, peerRead, peerTyping, unread, last],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
