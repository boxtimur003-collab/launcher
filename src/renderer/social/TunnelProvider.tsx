/** Держит туннель: раздаёт свой открытый мир друзьям и подключает к миру друга. */
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { onValue, ref, remove, serverTimestamp, set } from 'firebase/database';
import { rtdb } from './firebase';
import { socialError } from './errors';
import { useLauncher } from '../store';
import { WorldInviteBanner } from '../components/WorldInviteBanner';
import { JoinModal } from '../components/JoinModal';
import { isFresh, parseInvites, type InviteKind, type WorldInvite } from '../../shared/invite';
import { joinTarget } from '../../shared/activity';
import type { Friendship } from './model';
import { useSocial } from './SocialProvider';
import { useTurn } from './TurnProvider';
import { buildIceServers, hasTurn } from './ice';
import { useWorldBuildPublisher } from './worldBuilds';
import { hostWorld, joinWorld, type Link } from './tunnel';
import type { JoinTarget } from '../../shared/activity';

type Join = (hostUid: string) => Promise<JoinTarget>;
const Ctx = createContext<Join | null>(null);

interface Invites {
  /** Предложить другу открыть мир для сети. */
  askToOpen(friend: Friendship): Promise<void>;
  /** Кому предложение уже отправлено (uid друга), чтобы не слать его снова и снова. */
  asked: ReadonlySet<string>;
  worldRequest: { id: string; name: string; world: string; session: string; open: boolean } | null;
  worldAction(action: string, arg: string): void;
}
const InviteCtx = createContext<Invites | null>(null);

export function useWorldInvites(): Invites {
  const v = useContext(InviteCtx);
  if (!v) throw new Error('useWorldInvites вне TunnelProvider');
  return v;
}

function sendInvite(to: string, from: string, name: string, kind: InviteKind): Promise<void> {
  return set(ref(rtdb, `worldInvites/${to}/${from}`), { name, kind, at: serverTimestamp() });
}

export function useJoinWorld(): Join {
  const v = useContext(Ctx);
  if (!v) throw new Error('useJoinWorld вне TunnelProvider');
  return v;
}

export function TunnelProvider({ children }: { children: React.ReactNode }): JSX.Element {
  const L = useLauncher();
  const S = useSocial();
  const T = useTurn();
  const uid = S.status === 'ready' ? S.uid : null;
  useWorldBuildPublisher(uid);
  const servers = useRef(T.servers);
  servers.current = T.servers;
  const guest = useRef<Link | null>(null);

  const advertised = L.instances.find((i) => L.running.has(i.id));
  const advertisedActivity = advertised ? L.activity[advertised.id] : undefined;
  const lanPort = advertisedActivity?.where === 'lan' ? advertisedActivity.lanPort : undefined;
  const turnKey = JSON.stringify(T.servers);
  // список друзей читаем в момент запроса: новый друг не должен разрывать игру тем, кто уже в мире
  const friendIds = useRef<string[]>([]);
  friendIds.current = S.friends.filter((f) => f.state === 'friend').map((f) => f.otherUid);

  useEffect(() => {
    if (
      !uid ||
      !lanPort ||
      !hasTurn(servers.current) ||
      L.settings?.shareActivity === false ||
      L.settings?.ownerHidden === true
    )
      return;
    const link = hostWorld(uid, lanPort, () => friendIds.current, buildIceServers(servers.current));
    return () => link.close();
  }, [uid, lanPort, turnKey, L.settings?.shareActivity, L.settings?.ownerHidden]);

  // гость: когда игра, в которую он заходил, закрылась, туннель больше не нужен
  const running = L.running.size;
  const runningNow = useRef(running);
  runningNow.current = running;
  const base = useRef(0);
  const started = useRef(false);
  useEffect(() => {
    if (!guest.current) return;
    if (running > base.current) started.current = true;
    else if (started.current) {
      guest.current.close();
      guest.current = null;
      started.current = false;
    }
  }, [running]);

  const join = useCallback<Join>(
    async (hostUid) => {
      if (!uid) throw new Error('Войдите в аккаунт.');
      if (!hasTurn(servers.current))
        throw new Error('Для безопасного входа в мир требуется TURN. Обратитесь к администратору.');
      guest.current?.close();
      guest.current = null;
      started.current = false;
      base.current = runningNow.current;
      const link = await joinWorld(hostUid, uid, buildIceServers(servers.current));
      guest.current = link;
      // игра не запустилась — не держим порт открытым вечно
      setTimeout(() => {
        if (guest.current === link && !started.current) {
          link.close();
          guest.current = null;
        }
      }, 900_000);
      return { host: '127.0.0.1', port: link.port };
    },
    [uid],
  );

  // ---------- приглашения открыть мир ----------
  const [invites, setInvites] = useState<WorldInvite[]>([]);
  const [asked, setAsked] = useState<ReadonlySet<string>>(new Set());
  /** Кто ждёт, пока я открою мир: им отправим «открыл», как только мир откроется. */
  const waiting = useRef(new Map<string, number>());
  const [opening, setOpening] = useState<{
    id: string;
    name: string;
    world: string;
    session: string;
    open: boolean;
  } | null>(null);
  const localPlaying = L.instances.filter((i) => L.running.has(i.id));
  const localActivity = localPlaying.length === 1 ? L.activity[localPlaying[0]!.id] : undefined;
  const localWorld = localActivity?.where === 'single' ? localActivity.world : undefined;
  const localSession = localActivity?.where === 'single' ? localActivity.session : undefined;
  /** Друг, к которому заходим по приглашению «открыл». */
  const [joinFriend, setJoinFriend] = useState<string | null>(null);
  const lanNow = useRef<number | undefined>(undefined);
  lanNow.current = lanPort;
  const myName = S.status === 'ready' ? S.name : '';

  useEffect(() => {
    if (!uid) {
      setInvites([]);
      waiting.current.clear();
      setOpening(null);
      return;
    }
    return onValue(
      ref(rtdb, `worldInvites/${uid}`),
      (snap) => setInvites(parseInvites(snap.val() as Record<string, unknown> | null)),
      () => undefined,
    );
  }, [uid]);

  const drop = useCallback(
    (from: string) => {
      if (uid) void remove(ref(rtdb, `worldInvites/${uid}/${from}`)).catch(() => undefined);
    },
    [uid],
  );

  // старые приглашения чистим молча
  useEffect(() => {
    invites.filter((i) => !isFresh(i)).forEach((i) => drop(i.from));
  }, [invites, drop]);

  // мир открылся: сообщаем всем, кто просил
  useEffect(() => {
    if (
      !uid ||
      !lanPort ||
      L.settings?.shareActivity === false ||
      L.settings?.ownerHidden === true ||
      waiting.current.size === 0
    )
      return;
    for (const [to, at] of waiting.current) {
      if (Date.now() - at < 120_000 && friendIds.current.includes(to))
        void sendInvite(to, uid, myName, 'open').catch(() => undefined);
    }
    waiting.current.clear();
    setOpening(null);
  }, [uid, lanPort, myName, L.settings?.shareActivity, L.settings?.ownerHidden]);

  const askToOpen = useCallback<Invites['askToOpen']>(
    async (friend) => {
      if (!uid) throw new Error('Войдите в аккаунт.');
      try {
        await sendInvite(friend.otherUid, uid, myName, 'ask');
      } catch (e) {
        throw new Error(socialError(e));
      }
      setAsked((a) => new Set(a).add(friend.otherUid));
      setTimeout(
        () =>
          setAsked((a) => {
            const n = new Set(a);
            n.delete(friend.otherUid);
            return n;
          }),
        60_000,
      );
    },
    [uid, myName],
  );

  const current = invites.find(
    (i) => isFresh(i) && S.friends.some((f) => f.state === 'friend' && f.otherUid === i.from),
  );
  const currentId =
    current && localSession ? `${current.from}:${current.at}:${localSession}` : null;
  const accept = (i: WorldInvite): void => {
    drop(i.from);
    if (i.kind === 'open') {
      setJoinFriend(i.from);
      return;
    }
    if (!uid) return;
    if (L.settings?.shareActivity === false || L.settings?.ownerHidden === true) {
      L.toast(
        'error',
        'Включите «Показывать друзьям, где я играю» в настройках: иначе друг не сможет зайти в ваш мир.',
      );
      return;
    }
    if (lanNow.current) {
      void sendInvite(i.from, uid, myName, 'open').catch(() => undefined);
      L.toast('success', `Мир уже открыт. ${i.name} получил уведомление.`);
      return;
    }
    if (localWorld && localSession) {
      // Only a deliberate owner action reaches this branch. The game double-checks the actual world.
      const id = `${i.from}:${i.at}:${localSession}`;
      const friend = S.friends.find((f) => f.otherUid === i.from && f.state === 'friend');
      if (!friend) return;
      waiting.current.set(i.from, Date.now());
      setOpening({ id, name: friend.name, world: localWorld, session: localSession, open: true });
      L.toast('info', 'Открываю текущий мир для друзей…');
      return;
    }
    if (!L.instances.some((x) => L.running.has(x.id))) {
      L.toast(
        'info',
        'Запустите игру, зайдите в мир и откройте его для сети (Esc → «Открыть для сети»).',
      );
    } else {
      L.toast('info', 'В игре нажмите Esc → «Открыть для сети». Друг получит уведомление сразу.');
    }
    waiting.current.set(i.from, Date.now());
  };

  const jf = joinFriend ? S.friends.find((f) => f.otherUid === joinFriend) : undefined;
  const jp = jf ? S.presence[jf.otherUid] : undefined;
  const inviter = current ? S.friends.find((f) => f.otherUid === current.from) : undefined;
  const worldRequest =
    L.settings?.shareActivity === false || L.settings?.ownerHidden === true
      ? null
      : (opening ??
        (current?.kind === 'ask' && currentId && inviter && localWorld && localSession
          ? {
              id: currentId,
              name: inviter.name,
              world: localWorld,
              session: localSession,
              open: false,
            }
          : null));
  const worldAction = (action: string, arg: string): void => {
    if (current && currentId === arg && current.kind === 'ask') {
      if (action === 'world-accept') accept(current);
      if (action === 'world-decline') drop(current.from);
    }
    if (action === 'world-result' && opening && arg.startsWith(opening.id + '|')) {
      if (arg.endsWith('|error')) {
        L.toast('error', 'Мод не смог открыть мир. Откройте его вручную через меню паузы.');
      } else {
        L.toast('success', 'Мир открыт. Друзья могут присоединиться.');
      }
      setOpening(null);
    }
  };
  const toast = L.toast;
  useEffect(() => {
    if (!opening) return;
    if (
      L.settings?.shareActivity === false ||
      L.settings?.ownerHidden === true ||
      localWorld !== opening.world ||
      localSession !== opening.session
    ) {
      setOpening(null);
      return;
    }
    const timer = window.setTimeout(() => {
      toast('info', 'Мод не ответил. Откройте мир через меню паузы, и друг получит приглашение.');
      setOpening(null);
    }, 10000);
    return () => window.clearTimeout(timer);
  }, [opening, localWorld, localSession, L.settings?.shareActivity, L.settings?.ownerHidden, toast]);

  return (
    <Ctx.Provider value={join}>
      <InviteCtx.Provider value={{ askToOpen, asked, worldRequest, worldAction }}>
        {children}
        {current && inviter && (
          <WorldInviteBanner
            // имя берём из списка друзей: в самом приглашении его пишет отправитель, там можно подписаться чужим
            invite={{ ...current, name: inviter.name }}
            ready={current.kind === 'ask' || Boolean(joinTarget(S.presence[current.from]))}
            onAccept={() => accept(current)}
            onDecline={() => drop(current.from)}
          />
        )}
        {jf && jp && <JoinModal friend={jf} presence={jp} onClose={() => setJoinFriend(null)} />}
      </InviteCtx.Provider>
    </Ctx.Provider>
  );
}
