import { withTimeout } from './connection';
/** Текущая голосовая комната и звонки друзьям. Живёт, пока открыт лаунчер, поэтому звонок не прерывается при смене страницы. */
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import { onDisconnect, onValue, ref, remove, serverTimestamp, set } from 'firebase/database';
import { rtdb } from './firebase';
import { socialError } from './errors';
import { useSocial } from './SocialProvider';
import { VoiceSession, type CameraFacing, type VideoKind, type VoiceState } from './voice';
import { buildIceServers, hasTurn } from './ice';
import { useTurn } from './TurnProvider';
import { gameRingtoneActive, startRingtone, subscribeGameRingtone } from './ringtone';
import { loadAudioPrefs, onAudioPrefs } from './audioDevices';
import { useLauncher } from '../store';
import { parseMissed, type Friendship, type MissedCall } from './model';

export interface Room {
  gid: string;
  cid: string;
  /** Подпись: «Группа · канал» или имя друга. */
  label: string;
}

export interface IncomingCall {
  from: string;
  name: string;
  room: string;
}

interface Voice {
  room: Room | null;
  state: VoiceState | null;
  joining: boolean;
  /** Кому мы сейчас звоним. */
  calling: { uid: string; name: string } | null;
  incoming: IncomingCall[];
  /** Звонки, которые вы не услышали: лаунчер был закрыт или вы не ответили. */
  missed: MissedCall[];
  dismissMissed(from: string): Promise<void>;
  join(room: Room): Promise<void>;
  leave(): Promise<void>;
  toggleMute(): void;
  check(): Promise<string>;
  toggleDeafen(): void;
  setVideo(kind: VideoKind | null, facing?: CameraFacing,stillEligible?:()=>boolean): Promise<void>;
  call(f: Friendship): Promise<void>;
  cancelCall(): Promise<void>;
  accept(c: IncomingCall): Promise<void>;
  decline(c: IncomingCall): Promise<void>;
}

const Ctx = createContext<Voice | null>(null);

export function useVoice(): Voice {
  const v = useContext(Ctx);
  if (!v) throw new Error('useVoice вне VoiceProvider');
  return v;
}

const RING_SECONDS = 45;

export function VoiceProvider({ children }: { children: ReactNode }): JSX.Element {
  const L = useLauncher();
  const S = useSocial();
  const T = useTurn();
  // актуальные TURN-серверы; берём их в момент входа в комнату, поэтому новая настройка действует со следующего звонка
  const turnRef = useRef(T.servers);
  turnRef.current = T.servers;
  const uid = S.status === 'ready' ? S.uid : null;
  const [room, setRoom] = useState<Room | null>(null);
  const [state, setState] = useState<VoiceState | null>(null);
  const [joining, setJoining] = useState(false);
  const [calling, setCalling] = useState<Voice['calling']>(null);
  const [incoming, setIncoming] = useState<IncomingCall[]>([]);
  const [missed, setMissed] = useState<MissedCall[]>([]);
  const session = useRef<VoiceSession | null>(null);
  const callRef = useRef<Voice['calling']>(null);
  callRef.current = calling;
  const hadPeer = useRef(false);
  /** Собеседник сам отклонил звонок: пропущенным он для него не становится. */
  const declined = useRef(false);
  const ringTimer = useRef(0);
  const busy = useRef(false);
  const flags = useRef({ muted: false, deafened: false });

  const clearRing = useCallback(
    async (unanswered = false): Promise<void> => {
      window.clearTimeout(ringTimer.current);
      const c = callRef.current;
      setCalling(null);
      if (c && uid) {
        const node = ref(rtdb, `calls/${c.uid}/${uid}`);
        await withTimeout(onDisconnect(node).cancel(), 15000).catch(() => undefined);
        await withTimeout(remove(node), 15000).catch(() => undefined);
        // никто не ответил: оставляем пропущенный звонок, друг увидит его, когда откроет лаунчер
        if (unanswered) {
          await withTimeout(
            set(ref(rtdb, `missed/${c.uid}/${uid}`), {
              name: S.name,
              at: serverTimestamp(),
            }),
            15000,
          ).catch(() => undefined);
        }
      }
    },

    [uid, S.name],
  );

  const leave = useCallback(async (): Promise<void> => {
    const s = session.current;
    session.current = null;
    const unanswered = Boolean(callRef.current) && !hadPeer.current && !declined.current;
    declined.current = false;
    hadPeer.current = false;
    setRoom(null);
    setState(null);
    await clearRing(unanswered);
    if (s) await withTimeout(s.stop(), 15000).catch(() => undefined);
  }, [clearRing]);

  const join = useCallback(
    async (r: Room): Promise<void> => {
      if (!uid || busy.current) return;
      busy.current = true;
      setJoining(true);
      try {
        await leave();
        const turn = turnRef.current;
        const net = { iceServers: buildIceServers(turn), turn: hasTurn(turn) };
        const s = new VoiceSession(r.gid, r.cid, uid, S.name, (st) => setState(st), net);
        session.current = s;
        setRoom(r);
        await withTimeout(s.start(), 15000);
        s.setMuted(flags.current.muted);
        s.setDeafened(flags.current.deafened);
      } catch (e) {
        L.toast('error', socialError(e), 'connection');
        await leave();
      }
      setJoining(false);
      busy.current = false;
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [uid, S.name, leave],
  );

  // выход из аккаунта или закрытие — уходим из комнаты
  useEffect(() => {
    if (!uid) void leave();
  }, [uid, leave]);
  useEffect(() => () => void session.current?.stop(), []);

  // смена микрофона или динамиков в настройках действует сразу
  useEffect(() => {
    let prev = loadAudioPrefs();
    return onAudioPrefs((p) => {
      const old = prev;
      prev = p;
      const s = session.current;
      if (!s) return;
      if (p.speaker !== old.speaker) s.setSpeakerDevice(p.speaker);
      if (p.camera !== old.camera) {
        s.setCameraDevice(p.camera).catch(() =>
          L.toast('error', 'Не удалось включить выбранную камеру.', 'connection'),
        );
      }
      if (p.mic !== old.mic) {
        s.setMicDevice(p.mic).then(
          (ok) => !ok && L.toast('info', 'Микрофон сменится при следующем входе в канал.'),
          () => L.toast('error', 'Не удалось включить выбранный микрофон.', 'connection'),
        );
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // не удалось соединиться: говорим об этом сразу и объясняем причину
  const toldFailed = useRef(new Set<string>());
  useEffect(() => {
    if (!state) {
      toldFailed.current.clear();
      return;
    }
    for (const p of state.peers) {
      if (p.state === 'failed' && !toldFailed.current.has(p.uid)) {
        toldFailed.current.add(p.uid);
        L.toast('error', `Нет связи с ${p.name}. ${p.note}`, 'connection');
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);

  // собеседник появился → звонок принят; все ушли из звонка 1 на 1 → завершаем
  const peerCount = state?.peers.length ?? 0;
  useEffect(() => {
    if (!room) return;
    if (peerCount > 0) {
      hadPeer.current = true;
      if (callRef.current) void clearRing();
    } else if (hadPeer.current && room.gid === 'dm') {
      L.toast('info', 'Звонок завершён.');
      void leave();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [peerCount, room]);

  // входящие звонки
  useEffect(() => {
    setIncoming([]);
    if (!uid) return;
    return onValue(
      ref(rtdb, `calls/${uid}`),
      (s) => {
        const v = (s.val() as Record<string, { room: string; name: string }> | null) ?? {};
        setIncoming(Object.entries(v).map(([from, c]) => ({ from, name: c.name, room: c.room })));
      },
      () => undefined,
    );
  }, [uid]);

  // пропущенные звонки; пока лаунчер был закрыт, они копились на сервере
  useEffect(() => {
    setMissed([]);
    if (!uid) return;
    let first = true;
    let known = new Set<string>();
    return onValue(
      ref(rtdb, `missed/${uid}`),
      (s) => {
        const list = parseMissed(s.val() as Record<string, unknown> | null);
        setMissed(list);
        const fresh = list.filter((m) => !known.has(`${m.from}:${m.at}`));
        known = new Set(list.map((m) => `${m.from}:${m.at}`));
        if (!fresh.length) return;
        if (first) {
          L.toast(
            'info',
            list.length === 1
              ? `Пропущенный звонок от ${list[0]!.name}.`
              : `Пропущенных звонков: ${list.length}.`,
          );
        } else if (!document.hasFocus()) {
          try {
            new Notification(`Пропущенный звонок от ${fresh[0]!.name}`);
          } catch {
            /* остаётся отметка в списке друзей */
          }
        }
        first = false;
      },
      () => undefined,
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uid]);

  // мелодия и системное уведомление, пока кто-то звонит
  const ringing = incoming.length > 0 && !room;
  const outgoingRing = Boolean(calling) && peerCount === 0;
  const gameAudio = useSyncExternalStore(subscribeGameRingtone, gameRingtoneActive);
  useEffect(() => {
    if (!ringing) return;
    if (!document.hasFocus()) {
      // лаунчер может быть свёрнут в трей: показываем окно, не отбирая фокус у игры
      void window.timor.window.ring().catch(() => undefined);
      try {
        new Notification(`${incoming[0]!.name} звонит вам`);
      } catch {
        /* остаётся окно в лаунчере */
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ringing, incoming.length]);
  // The Minecraft mod plays the same distinct sounds while its audio lease is alive.
  // On exit or mixer failure the launcher resumes automatically, without double audio.
  useEffect(() => {
    if (gameAudio) return;
    if (ringing) return startRingtone('incoming');
    if (outgoingRing) return startRingtone('outgoing');
  }, [gameAudio, ringing, outgoingRing]);

  const value = useMemo<Voice>(
    () => ({
      room,
      state,
      joining,
      calling,
      incoming,
      missed,
      async dismissMissed(from) {
        if (uid)
          await withTimeout(remove(ref(rtdb, `missed/${uid}/${from}`)), 15000).catch(
            () => undefined,
          );
      },
      join,
      leave,
      check() {
        return session.current?.check() ?? Promise.resolve('Сначала начните звонок.');
      },
      toggleMute() {
        flags.current.muted = !flags.current.muted;
        session.current?.setMuted(flags.current.muted);
      },
      async setVideo(kind,facing,stillEligible){
        const active=session.current;
        await active?.setVideo(kind,facing,()=>session.current===active&&(!stillEligible||stillEligible()));
      },
      toggleDeafen() {
        flags.current.deafened = !flags.current.deafened;
        session.current?.setDeafened(flags.current.deafened);
      },
      async call(f) {
        if (!uid) return;
        const offline = !S.presence[f.otherUid];
        await join({ gid: 'dm', cid: f.id, label: f.name });
        if (!session.current) return;
        // перезвонить: старый пропущенный от этого друга больше не нужен
        void remove(ref(rtdb, `missed/${uid}/${f.otherUid}`)).catch(() => undefined);
        const node = ref(rtdb, `calls/${f.otherUid}/${uid}`);
        try {
          await withTimeout(onDisconnect(node).remove(), 15000);
          await withTimeout(set(node, { room: f.id, name: S.name }), 15000);
        } catch (e) {
          L.toast('error', socialError(e), 'connection');
          await leave();
          return;
        }
        setCalling({ uid: f.otherUid, name: f.name });
        callRef.current = { uid: f.otherUid, name: f.name };
        ringTimer.current = window.setTimeout(() => {
          if (callRef.current?.uid === f.otherUid) {
            L.toast(
              'info',
              offline
                ? `${f.name} не в сети. Звонок останется у него в пропущенных.`
                : `${f.name} не ответил. Звонок останется у него в пропущенных.`,
            );
            void leave();
          }
        }, RING_SECONDS * 1000);
      },
      cancelCall: leave,
      async accept(c) {
        if (!uid) return;
        await join({ gid: 'dm', cid: c.room, label: c.name });
        await withTimeout(remove(ref(rtdb, `calls/${uid}/${c.from}`)), 15000).catch(
          () => undefined,
        );
      },
      async decline(c) {
        if (!uid) return;
        await withTimeout(remove(ref(rtdb, `calls/${uid}/${c.from}`)), 15000).catch(
          () => undefined,
        );
      },
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [room, state, joining, calling, incoming, missed, join, leave, uid, S.name, S.presence],
  );

  // собеседник отклонил звонок — запись о нём исчезла, а мы всё ещё звоним
  useEffect(() => {
    if (!uid || !calling) return;
    let seen = false;
    return onValue(
      ref(rtdb, `calls/${calling.uid}/${uid}`),
      (s) => {
        if (s.exists()) {
          seen = true;
        } else if (seen && callRef.current && !hadPeer.current) {
          L.toast('info', `${callRef.current.name} отклонил звонок.`);
          declined.current = true;
          void leave();
        }
      },
      () => undefined,
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uid, calling?.uid]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
