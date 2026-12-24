import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { deleteDoc, doc, onSnapshot, serverTimestamp, setDoc } from 'firebase/firestore';
import { db } from './firebase';
import { useSocial } from './SocialProvider';
import { useTurn } from './TurnProvider';
import { useWorldInvites } from './TunnelProvider';
import { useLauncher } from '../store';
import { Modal } from '../components/ui';
import { BuildCard } from '../components/BuildCard';
import { PeerBuildChannel, type PeerControl } from './peerBuildChannel';
import {
  publishPeerOffer,
  publishPeerAnswer,
  removePeerSession,
  watchPeerSession,
} from './peerBuildSignaling';
import {
  configuredPeerTurn,
  localPeerId,
  parsePeerSignal,
  type PeerSignal,
} from '../../shared/peerBuildSignal';
import {
  decodeLocalFrame,
  localTransferBytes,
  LOCAL_TRANSFER_MAX_AGE,
  parseLocalBuildOffer,
  sendLocalFrames,
  type LocalBuildOffer,
  type LocalBuildPreview,
} from '../../shared/localBuildTransfer';
import type { BuildImportOptions } from '../../shared/buildManifest';
type PeerApi = {
  enabled: boolean;
  available(uid: string): boolean;
  preview(id: string, include: boolean): Promise<LocalBuildPreview>;
  start(
    id: string,
    uid: string,
    preview: LocalBuildPreview,
    approved: string[],
    include: boolean,
  ): Promise<void>;
};
const Ctx = createContext<PeerApi>({
  enabled: false,
  available: () => false,
  preview: async () => {
    throw new Error('Обмен недоступен');
  },
  start: async () => {
    throw new Error('Обмен недоступен');
  },
});
export const usePeerBuild = () => useContext(Ctx);
type Active = {
  controller: AbortController;
  channel?: PeerBuildChannel;
  session?: PeerSignal;
  nativeId?: string;
  stop?: () => void;
  uid: string;
  networkDone?: boolean;
};
type Review = { offer: LocalBuildOffer; name: string; resolve(v: BuildImportOptions | null): void };
const cap = (uid: string) => doc(db, 'localBuildCapabilities', uid);
const transfer = (uid: string) => doc(db, 'localBuildTransfers', uid);
const safePromise = <T,>(p: Promise<T>) => {
  void p.catch(() => undefined);
  return p;
};
const sha512 = async (o: LocalBuildOffer) =>
  Array.from(
    new Uint8Array(
      await crypto.subtle.digest('SHA-512', new TextEncoder().encode(JSON.stringify(o))),
    ),
  )
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
export function PeerBuildProvider({ children }: { children: ReactNode }) {
  const S = useSocial(),
    L = useLauncher(),
    T = useTurn(),
    W = useWorldInvites();
  const [native, setNative] = useState(false),
    [capReady, setCapReady] = useState(false),
    [caps, setCaps] = useState<Record<string, number>>({}),
    [clock, setClock] = useState(Date.now());
  const [incoming, setIncoming] = useState<PeerSignal | null>(null),
    [review, setReview] = useState<Review | null>(null),
    [progress, setProgress] = useState<{ title: string; done: number; total: number } | null>(null);
  const active = useRef<Active | null>(null),
    live = useRef({ S, L, T, W });
  live.current = { S, L, T, W };
  const enabled =
    native &&
    S.status === 'ready' &&
    !!S.uid &&
    L.settings?.ownerHidden !== true &&
    configuredPeerTurn(T.servers).length > 0;
  const friends = S.friends.filter((f) => f.state === 'friend');
  const friendsKey = friends
    .map((f) => f.otherUid)
    .sort()
    .join(',');
  const available = useCallback(
    (uid: string) =>
      enabled &&
      capReady &&
      W.desktopEligible.has(uid) &&
      friendsKey.split(',').includes(uid) &&
      (caps[uid] ?? 0) > clock - 60_000,
    [enabled, capReady, W.desktopEligible, friendsKey, caps, clock],
  );
  useEffect(() => {
    let mounted = true;
    void window.timor.peerBuild?.enabled().then(
      (v) => {
        if (mounted) setNative(v);
      },
      () => undefined,
    );
    return () => {
      mounted = false;
    };
  }, []);
  useEffect(() => {
    if (!enabled || !S.uid) {
      setCapReady(false);
      return;
    }
    const uid = S.uid;
    let done = false;
    const heartbeat = () => {
      void setDoc(cap(uid), { kind: 'windows-exe-peer-build-v1', at: serverTimestamp() }).then(
        () => {
          if (!done) setCapReady(true);
        },
        () => {
          if (!done) setCapReady(false);
        },
      );
    };
    heartbeat();
    const timer = setInterval(heartbeat, 20000),
      time = setInterval(() => setClock(Date.now()), 5000);
    return () => {
      done = true;
      clearInterval(timer);
      clearInterval(time);
      setCapReady(false);
      void deleteDoc(cap(uid)).catch(() => undefined);
    };
  }, [enabled, S.uid]);
  useEffect(() => {
    if (!enabled || !S.uid) return;
    const uid = S.uid;
    const stops = friendsKey
      .split(',')
      .filter(Boolean)
      .map((id) =>
        onSnapshot(
          cap(id),
          { includeMetadataChanges: true },
          (snap) => {
            const value = snap.data();
            setCaps((c) => ({
              ...c,
              [id]:
                !snap.metadata.fromCache &&
                !snap.metadata.hasPendingWrites &&
                value?.kind === 'windows-exe-peer-build-v1'
                  ? (value?.at?.toMillis?.() ?? 0)
                  : 0,
            }));
          },
          () => setCaps((c) => ({ ...c, [id]: 0 })),
        ),
      );
    const stop = onSnapshot(
      transfer(uid),
      { includeMetadataChanges: true },
      (snap) => {
        const p =
          !snap.metadata.fromCache && !snap.metadata.hasPendingWrites
            ? parsePeerSignal(snap.data())
            : null;
        setIncoming(
          p?.state === 'offered' && p.to === uid && friendsKey.split(',').includes(p.from)
            ? p
            : null,
        );
      },
      () => setIncoming(null),
    );
    return () => {
      stops.forEach((s) => s());
      stop();
      setCaps({});
      setIncoming(null);
    };
  }, [enabled, S.uid, friendsKey]);
  useEffect(() => {
    const a = active.current;
    if (
      a &&
      (!enabled ||
        !capReady ||
        a.uid !== S.uid ||
        (!a.networkDone &&
          a.session &&
          !available(a.session.from === a.uid ? a.session.to : a.session.from)))
    )
      a.controller.abort();
  }, [enabled, capReady, S.uid, available]);
  useEffect(
    () => () => {
      active.current?.controller.abort();
    },
    [],
  );
  async function finish(a: Active, err?: unknown) {
    a.stop?.();
    a.channel?.close();
    a.controller.abort();
    if (a.nativeId && err) await window.timor.peerBuild.cancel(a.nativeId).catch(() => undefined);
    if (a.session) await removePeerSession(a.session, a.uid).catch(() => undefined);
    if (active.current === a) {
      active.current = null;
      setReview(null);
      setProgress(null);
    }
    if (err)
      live.current.L.toast('error', err instanceof Error ? err.message : 'Обмен сборкой прерван');
  }
  function reserve(uid: string) {
    if (active.current) throw new Error('Другой обмен уже выполняется');
    const a: Active = { uid, controller: new AbortController() };
    active.current = a;
    return a;
  }
  function watch(a: Active, s: PeerSignal, change: (p: PeerSignal) => void) {
    a.stop = watchPeerSession(s, change, () => {
      if (!a.networkDone) a.controller.abort();
    });
  }
  async function start(
    id: string,
    friendUid: string,
    preview: LocalBuildPreview,
    approved: string[],
    include: boolean,
  ) {
    if (!S.uid || !available(friendUid)) throw new Error('Друг недоступен для приватного обмена');
    const friend = friends.find((f) => f.otherUid === friendUid)!;
    const a = reserve(S.uid);
    try {
      setProgress({ title: 'Проверяем файлы', done: 0, total: 0 });
      const { offer, expected } = await window.timor.peerBuild.prepare(
        {
          instanceId: id,
          from: S.uid,
          to: friendUid,
          recipientName: friend.name,
          preview,
          approved,
        },
        include,
      );
      a.nativeId = offer.id;
      if (a.controller.signal.aborted) throw new Error('Обмен отменён');
      const channel = (a.channel = new PeerBuildChannel(offer.id, T.servers, a.controller.signal));
      const p: PeerSignal = {
        ...expected,
        friendId: localPeerId(offer.from, offer.to),
        issuedAt: offer.issuedAt,
        expiresAt: offer.issuedAt + LOCAL_TRANSFER_MAX_AGE,
        state: 'offered',
        offerSdp: await channel.offer(),
      };
      a.session = p;
      const request = safePromise(channel.waitControl('request-offer', 180000));
      await publishPeerOffer(p);
      setProgress({ title: 'Друг проверяет предложение', done: 0, total: expected.bytes });
      void (async () => {
        try {
          let answer: string | undefined;
          watch(a, p, (s) => {
            if (s.state === 'connecting') answer = s.answerSdp;
          });
          const until = Date.now() + 120000;
          while (!answer) {
            if (a.controller.signal.aborted || Date.now() > until)
              throw new Error('Друг не ответил');
            await new Promise((r) => setTimeout(r, 200));
          }
          await channel.applyAnswer(answer);
          await channel.waitOpen();
          await request;
          const ready = safePromise(channel.waitControl('ready', 180000));
          channel.sendControl({ type: 'offer', offer });
          await ready;
          let done = 0;
          async function* frames() {
            for (;;) {
              const x = await window.timor.peerBuild.next(offer.id);
              if (!x) return;
              yield x;
              done += decodeLocalFrame(x).payload.byteLength;
              setProgress({ title: 'Передаём другу', done, total: expected.bytes });
            }
          }
          await sendLocalFrames(channel.data(), frames(), a.controller.signal, p.expiresAt, () =>
            channel.waitAck(),
          );
          const receipt = safePromise(channel.waitControl('received', 180000));
          channel.sendControl({ type: 'end' });
          await receipt;
          a.networkDone = true;
          channel.sendControl({ type: 'receipt-ok' });
          await window.timor.peerBuild.finishSend(offer.id);
          await new Promise((r) => setTimeout(r, 350));
          live.current.L.toast(
            'success',
            'Друг получил и проверил локальные файлы. Установка отдельно.',
          );
          await finish(a);
        } catch (e) {
          await finish(a, e);
        }
      })();
    } catch (e) {
      await finish(a, e);
      throw e;
    }
  }
  async function receive(p: PeerSignal) {
    if (!S.uid || !available(p.from)) return;
    const friend = friends.find((f) => f.otherUid === p.from)!;
    const a = reserve(S.uid);
    a.session = p;
    setIncoming(null);
    try {
      setProgress({ title: 'Согласуем защищённый канал', done: 0, total: p.bytes });
      const channel = (a.channel = new PeerBuildChannel(p.id, T.servers, a.controller.signal));
      const answer = await channel.answer(p.offerSdp);
      const requested = safePromise(channel.waitControl('offer', 180000));
      await publishPeerAnswer(p, answer);
      watch(a, p, () => undefined);
      await channel.waitOpen();
      channel.sendControl({ type: 'request-offer' });
      const message = await requested;
      const offer = parseLocalBuildOffer(message.offer);
      if (
        !offer ||
        offer.id !== p.id ||
        offer.from !== p.from ||
        offer.to !== p.to ||
        offer.issuedAt !== p.issuedAt ||
        localTransferBytes(offer) !== p.bytes ||
        (await sha512(offer)) !== p.fingerprint
      )
        throw new Error('Состав сборки не совпадает с предложением');
      const choice = await new Promise<BuildImportOptions | null>((resolve) => {
        const abort = () => resolve(null);
        a.controller.signal.addEventListener('abort', abort, { once: true });
        setReview({
          offer,
          name: friend.name,
          resolve: (v) => {
            a.controller.signal.removeEventListener('abort', abort);
            resolve(v);
          },
        });
      });
      setReview(null);
      if (!choice || a.controller.signal.aborted) throw new Error('Получатель отменил обмен');
      a.nativeId = p.id;
      await window.timor.peerBuild.accept(offer, p, friend.name);
      const next = () =>
        safePromise(
          channel.wait(
            (
              x,
            ): x is
              | Uint8Array
              | Extract<
                  PeerControl,
                  { type: 'request-offer' | 'ready' | 'end' | 'received' | 'receipt-ok' }
                > => x instanceof Uint8Array || x.type === 'end',
          ),
        );
      let pending = next();
      channel.sendControl({ type: 'ready' });
      let done = 0;
      for (;;) {
        const x = await pending;
        if (!(x instanceof Uint8Array)) break;
        const frame = decodeLocalFrame(x);
        await window.timor.peerBuild.frame(p.id, x);
        done += frame.payload.length;
        setProgress({ title: 'Получаем файлы', done, total: p.bytes });
        pending = next();
        channel.sendControl({
          type: 'ack',
          index: frame.index,
          nextOffset: frame.offset + frame.payload.length,
        });
      }
      if (done !== p.bytes) throw new Error('Получены не все данные');
      setProgress({ title: 'Проверяем файлы', done, total: p.bytes });
      await window.timor.peerBuild.complete(p.id);
      a.networkDone = true;
      a.stop?.();
      const receipt = safePromise(channel.waitControl('receipt-ok', 15000));
      channel.sendControl({ type: 'received' });
      await receipt.catch(() => undefined);
      channel.close();
      await removePeerSession(p, a.uid).catch(() => undefined);
      if (a.controller.signal.aborted) throw new Error('Обмен прерван');
      setProgress({ title: 'Устанавливаем проверенную сборку', done, total: p.bytes });
      const inst = await window.timor.peerBuild.install(p.id, choice);
      await live.current.L.refresh();
      live.current.L.select(inst.id);
      live.current.L.setPage('library');
      live.current.L.toast('success', 'Сборка друга установлена. Запуск только вручную.');
      await finish(a);
    } catch (e) {
      await finish(a, e);
    }
  }
  const value: PeerApi = {
    enabled,
    available,
    preview: (id, include) => window.timor.peerBuild.preview(id, include),
    start,
  };
  return (
    <Ctx.Provider value={value}>
      {children}
      {enabled && incoming && !active.current && available(incoming.from) && (
        <aside className="peer-build-box">
          <strong>Друг предлагает сборку</strong>
          <p>
            {friends.find((f) => f.otherUid === incoming.from)?.name} ·{' '}
            {(incoming.bytes / 1024 / 1024).toFixed(1)} МБ локальных файлов
          </p>
          <button className="btn primary" onClick={() => void receive(incoming)}>
            Посмотреть состав
          </button>
          <button
            className="btn"
            onClick={() => {
              setIncoming(null);
              void removePeerSession(incoming, S.uid!).catch(() => undefined);
            }}
          >
            Отказаться
          </button>
        </aside>
      )}
      {progress && (
        <aside className="peer-build-box">
          <strong>{progress.title}</strong>
          {progress.total > 0 && (
            <>
              <progress max={progress.total} value={progress.done} />
              <small>
                {(progress.done / 1048576).toFixed(1)} / {(progress.total / 1048576).toFixed(1)} МБ
                локальных данных
              </small>
            </>
          )}
          <button
            className="btn"
            onClick={() => {
              const a = active.current;
              a?.controller.abort();
              if (a) void window.timor.peerBuild.cancel(a.nativeId).catch(() => undefined);
            }}
          >
            Отменить
          </button>
        </aside>
      )}
      {review && <ReviewDialog review={review} />}
    </Ctx.Provider>
  );
}
function ReviewDialog({ review }: { review: Review }) {
  const L = useLauncher(),
    [trusted, setTrusted] = useState(false),
    [choice, setChoice] = useState('default'),
    [source, setSource] = useState('');
  return (
    <Modal title="Проверить сборку друга" onClose={() => review.resolve(null)}>
      <BuildCard build={review.offer.manifest} />
      <p>
        {review.name} предлагает следующие локальные архивы. Они не подтверждены Modrinth. Моды
        могут исполнять код, а получатель самостоятельно проверяет автора и права распространения.
      </p>
      <ul className="peer-build-files">
        {review.offer.files.map((f) => (
          <li key={f.folder + '/' + f.filename}>
            {f.folder}/{f.filename} · {(f.size / 1048576).toFixed(1)} МБ
          </li>
        ))}
      </ul>
      <label className="field">
        Настройки игры
        <select value={choice} onChange={(e) => setChoice(e.target.value)}>
          <option value="default">Стандартные</option>
          <option value="own">Мои</option>
          {!!Object.keys(review.offer.manifest.options).length && (
            <option value="friend">Настройки друга</option>
          )}
        </select>
      </label>
      {choice === 'own' && (
        <label className="field">
          Моя сборка
          <select value={source} onChange={(e) => setSource(e.target.value)}>
            <option value="">Стандартные</option>
            {L.instances
              .filter((i) => i.mcVersion === review.offer.manifest.mcVersion)
              .map((i) => (
                <option key={i.id} value={i.id}>
                  {i.name}
                </option>
              ))}
          </select>
        </label>
      )}
      <label className="row">
        <input type="checkbox" checked={trusted} onChange={(e) => setTrusted(e.target.checked)} />Я
        доверяю источнику этих файлов и разрешаю их получение
      </label>
      <button
        className="btn primary"
        disabled={!trusted}
        onClick={() =>
          review.resolve({
            friendOptions: choice === 'friend',
            fromId: choice === 'own' ? source || undefined : undefined,
          })
        }
      >
        Получить и установить
      </button>
    </Modal>
  );
}
