import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { onChildAdded, onValue, push, ref, serverTimestamp, set, update } from 'firebase/database';
import { auth, rtdb } from '../social/firebase';
import { useSocial } from '../social/SocialProvider';
import { CinemaVoice } from './CinemaVoice';
import { parseVideo, type Video } from '../../shared/video';

/** Кинозал для exe и apk. Комнаты общие с сайтом (web/assets/watch.js). */

interface State {
  url: string;
  playing: boolean;
  pos: number;
  at: number;
}
interface Player {
  time(): number;
  paused(): boolean;
  play(): void;
  pause(): void;
  seek(t: number): void;
  ready(): boolean;
  length(): number;
}

const page: CSSProperties = {
  position: 'fixed',
  inset: 0,
  zIndex: 9000,
  overflow: 'auto',
  background: '#141833',
  color: '#eef',
  padding: 'max(12px, env(safe-area-inset-top)) 12px 12px',
  display: 'flex',
  flexDirection: 'column',
  gap: 8,
};
const field: CSSProperties = {
  font: 'inherit',
  padding: '8px 12px',
  borderRadius: 10,
  border: 0,
  background: '#fff',
  color: '#111',
};
const button: CSSProperties = { ...field, background: '#5b7cfa', color: '#fff', cursor: 'pointer' };
const screen: CSSProperties = {
  width: '100%',
  maxWidth: 'calc(60vh * 16 / 9)',
  alignSelf: 'center',
  aspectRatio: '16 / 9',
  flexShrink: 0,
  background: '#000',
  border: 0,
};

/** Плеер нужного вида. Без чужих скриптов: YouTube и Rutube управляются через postMessage. */
function Screen({
  video,
  onPlayer,
}: {
  video: Video;
  onPlayer(p: Player | null): void;
}): JSX.Element {
  const frame = useRef<HTMLIFrameElement>(null);
  const file = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    if (video.kind === 'file') {
      const v = file.current!;
      onPlayer({
        time: () => v.currentTime,
        paused: () => v.paused,
        play: () => void v.play().catch(() => undefined),
        pause: () => v.pause(),
        seek: (t) => (v.currentTime = t),
        ready: () => v.readyState > 0,
        length: () => v.duration || 0,
      });
      return () => onPlayer(null);
    }
    if (video.kind === 'reddit') return;
    const yt = video.kind === 'youtube';
    let time = 0;
    let paused = true;
    let ready = false;
    let length = 0;
    const send = (msg: object): void =>
      frame.current?.contentWindow?.postMessage(JSON.stringify(msg), '*');
    const receive = (e: MessageEvent): void => {
      if (e.source !== frame.current?.contentWindow || typeof e.data !== 'string') return;
      let d: {
        type?: string;
        data?: { time?: number; state?: string; duration?: number };
        info?: { currentTime?: number; playerState?: number; duration?: number };
      };
      try {
        d = JSON.parse(e.data);
      } catch {
        return;
      }
      ready = true;
      length = Number(d.info?.duration || d.data?.duration || length);
      if (d.info?.currentTime !== undefined) time = d.info.currentTime;
      if (d.info?.playerState !== undefined) paused = d.info.playerState !== 1;
      if (d.type === 'player:currentTime') time = Number(d.data?.time);
      if (d.type === 'player:changeState') paused = d.data?.state !== 'playing';
    };
    window.addEventListener('message', receive);
    // YouTube начинает присылать время только после этого приветствия
    const hello = yt ? window.setInterval(() => send({ event: 'listening' }), 1000) : 0;
    const command = (func: string, rutube: string, args: unknown[] = [], data: object = {}): void =>
      send(yt ? { event: 'command', func, args } : { type: `player:${rutube}`, data });
    onPlayer({
      time: () => time,
      paused: () => paused,
      play: () => command('playVideo', 'play'),
      pause: () => command('pauseVideo', 'pause'),
      ready: () => ready,
      length: () => length,
      seek: (t) => command('seekTo', 'setCurrentTime', [t, true], { time: t }),
    });
    return () => {
      window.removeEventListener('message', receive);
      window.clearInterval(hello);
      onPlayer(null);
    };
  }, [video, onPlayer]);

  if (video.kind === 'file') return <video ref={file} style={screen} src={video.src} playsInline />;
  return (
    <iframe
      ref={frame}
      style={screen}
      src={video.kind === 'youtube' ? `${video.src}&controls=0&rel=0&disablekb=1&fs=0` : video.src}
      title="Плеер"
      allow="autoplay; fullscreen"
      allowFullScreen
    />
  );
}

export function Cinema({ onClose }: { onClose(): void }): JSX.Element {
  const S = useSocial();
  const me = S.uid!;
  const user = auth.currentUser;
  const owner = user?.email === 'boxtimur003@gmail.com' && user.emailVerified;
  const [room, setRoom] = useState<string | null>(null);
  const [rooms, setRooms] = useState<[string, string][]>([]);
  const [state, setState] = useState<State | null>(null);
  const [chat, setChat] = useState<{ key: string; name: string; text: string }[]>([]);
  const [title, setTitle] = useState('');
  const [url, setUrl] = useState('');
  const [text, setText] = useState('');
  const [note, setNote] = useState('');
  const [members, setMembers] = useState<string[]>([]);
  useEffect(() => {
    if (!room || !owner) return;
    return onValue(ref(rtdb, `watch/${room}/members`), (s) =>
      setMembers(Object.keys(s.val() ?? {})),
    );
  }, [room, owner]);
  const player = useRef<Player | null>(null);
  const offset = useRef(0);
  const latest = useRef<State | null>(null);
  latest.current = state;
  const [onPlayer] = useState(() => (p: Player | null) => void (player.current = p));

  const attempt = (p: Promise<unknown>): void =>
    void p.catch(() => setNote('Не получилось. Загружены ли правила Firebase?'));

  useEffect(
    () => onValue(ref(rtdb, '.info/serverTimeOffset'), (s) => (offset.current = s.val() || 0)),
    [],
  );
  useEffect(
    () =>
      onValue(
        ref(rtdb, `watchInvites/${me}`),
        (s) => setRooms(Object.entries(s.val() ?? {}) as [string, string][]),
        () => undefined,
      ),
    [me],
  );
  useEffect(() => {
    if (!room) return;
    const lost = (): void => setNote('Комната недоступна.');
    setChat([]);
    setState(null);
    const a = onValue(ref(rtdb, `watch/${room}/state`), (s) => setState(s.val()), lost);
    const b = onChildAdded(
      ref(rtdb, `watch/${room}/chat`),
      (s) => setChat((c) => [...c, { key: s.key!, ...s.val() }]),
      lost,
    );
    return () => {
      a();
      b();
    };
  }, [room]);
  const link = state?.url;
  const video = useMemo(() => (link ? parseVideo(link) : null), [link]);

  // админ публикует своё состояние, остальные подстраиваются; synced = админ вернулся на сохранённое место
  const synced = useRef('');
  const [clock, setClock] = useState({ time: 0, length: 0, paused: true });
  const tick = useRef<() => void>(() => undefined);
  tick.current = () => {
    const p = player.current;
    const s = latest.current;
    if (!room || !p || !s || !p.ready()) return;
    setClock({ time: p.time() || 0, length: p.length(), paused: p.paused() });
    const want = s.pos + (s.playing ? Math.max(0, Date.now() + offset.current - s.at) / 1000 : 0);
    if (owner) {
      if (synced.current !== room + s.url) {
        synced.current = room + s.url;
        p.seek(s.pos);
        p.pause();
        return;
      }
      return void update(ref(rtdb, `watch/${room}/state`), {
        playing: !p.paused(),
        pos: p.time() || 0,
        at: serverTimestamp(),
      }).catch(() => undefined);
    }
    if (Math.abs(p.time() - want) > (s.playing ? 1 : 0.3)) p.seek(want);
    if (s.playing === p.paused()) {
      if (s.playing) p.play();
      else p.pause();
    }
  };
  useEffect(() => {
    const t = window.setInterval(() => tick.current(), 500);
    return () => window.clearInterval(t);
  }, []);
  // команды админа долетают сразу, без ожидания таймера
  useEffect(() => {
    if (!owner) tick.current();
  }, [state, owner]);
  useEffect(() => {
    synced.current = '';
  }, [room]);
  // доступ закрыли — выходим из комнаты
  useEffect(() => {
    if (!owner && room && !rooms.some(([id]) => id === room)) {
      setRoom(null);
      setNote('Доступ в зал закрыт.');
    }
  }, [owner, room, rooms]);
  const act = (f: (p: Player) => void): void => {
    if (!player.current) return;
    f(player.current);
    window.setTimeout(() => tick.current(), 150);
  };
  const box = useRef<HTMLDivElement>(null);
  const hhmm = (t: number): string =>
    `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;

  const enter = async (id: string): Promise<void> => {
    if (!owner) await set(ref(rtdb, `watch/${id}/members/${me}`), true);
    setNote('');
    setRoom(id);
  };
  const create = async (): Promise<void> => {
    const r = push(ref(rtdb, 'watch'));
    await set(r, { owner: me, name: title.trim() || 'Комната', members: { [me]: true } });
    await set(ref(rtdb, `watchInvites/${me}/${r.key}`), title.trim() || 'Комната');
    await enter(r.key!);
  };
  const show = (): void => {
    if (!parseVideo(url)) return setNote('Эта ссылка не поддерживается.');
    setNote('');
    attempt(
      set(ref(rtdb, `watch/${room}/state`), {
        url: url.trim(),
        playing: false,
        pos: 0,
        at: serverTimestamp(),
      }),
    );
  };
  const say = (): void => {
    const t = text.trim();
    if (!t) return;
    setText('');
    attempt(
      Promise.resolve(push(ref(rtdb, `watch/${room}/chat`), { uid: me, name: S.name, text: t })),
    );
  };

  return (
    <div style={page}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <b>🎬 Кинозал</b>
        <button style={button} onClick={room ? () => setRoom(null) : onClose}>
          {room ? 'Выйти из комнаты' : 'Закрыть'}
        </button>
      </div>
      {note && <small>{note}</small>}
      {!room ? (
        <>
          {owner && (
            <>
              <input
                style={field}
                placeholder="Название комнаты"
                maxLength={40}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
              <button style={button} onClick={() => attempt(create())}>
                Создать комнату
              </button>
            </>
          )}
          {rooms.map(([id, name]) => (
            <button key={id} style={button} onClick={() => attempt(enter(id))}>
              Войти: {name}
            </button>
          ))}
          {!rooms.length && <small>Приглашения появятся здесь.</small>}
        </>
      ) : (
        <>
          <div
            ref={box}
            style={{ display: 'flex', flexDirection: 'column', gap: 6, background: '#000' }}
          >
            <div style={{ position: 'relative', display: 'flex', flexDirection: 'column' }}>
              {video ? (
                <Screen key={video.src} video={video} onPlayer={onPlayer} />
              ) : (
                <div style={screen} />
              )}
              {video && video.kind !== 'reddit' && (
                <div
                  style={{ position: 'absolute', inset: 0 }}
                  onClick={() => owner && act((p) => (p.paused() ? p.play() : p.pause()))}
                />
              )}
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
              {owner && (
                <>
                  <button
                    style={button}
                    onClick={() => act((p) => (p.paused() ? p.play() : p.pause()))}
                  >
                    {clock.paused ? '▶' : '⏸'}
                  </button>
                  <button
                    style={button}
                    onClick={() => act((p) => p.seek(Math.max(0, p.time() - 10)))}
                  >
                    −10
                  </button>
                  <button style={button} onClick={() => act((p) => p.seek(p.time() + 10))}>
                    +10
                  </button>
                </>
              )}
              <input
                type="range"
                style={{ flex: 1, minWidth: 100 }}
                max={clock.length || 1}
                value={clock.time}
                disabled={!owner}
                onChange={(e) => {
                  const t = Number(e.target.value);
                  setClock((c) => ({ ...c, time: t }));
                  act((p) => p.seek(t));
                }}
              />
              <small>
                {hhmm(clock.time)} / {hhmm(clock.length)}
              </small>
              {!owner && (
                <button style={button} onClick={() => act((p) => p.play())}>
                  🔊 Подключить
                </button>
              )}
              <button style={button} onClick={() => void box.current?.requestFullscreen?.()}>
                ⛶
              </button>
            </div>
          </div>
          {owner && (
            <>
              <input
                style={field}
                placeholder="Ссылка: YouTube, Rutube, Reddit или .mp4"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
              />
              <button style={button} onClick={show}>
                Показать всем
              </button>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {S.friends
                  .filter((f) => f.state === 'friend')
                  .map((f) => {
                    const has = members.includes(f.otherUid);
                    return (
                      <button
                        key={f.id}
                        style={{ ...button, background: has ? '#c0475a' : button.background }}
                        onClick={() =>
                          attempt(
                            update(ref(rtdb), {
                              [`watchInvites/${f.otherUid}/${room}`]: has
                                ? null
                                : rooms.find(([id]) => id === room)?.[1] || 'Комната',
                              [`watch/${room}/members/${f.otherUid}`]: has ? null : true,
                            }),
                          )
                        }
                      >
                        {has ? '✕ Забрать: ' : '+ Доступ: '}
                        {f.name}
                      </button>
                    );
                  })}
              </div>
            </>
          )}
          <CinemaVoice key={room} room={room} me={me} name={S.name} button={button} />
          <div style={{ flex: 1, minHeight: 80, overflow: 'auto', overflowWrap: 'anywhere' }}>
            {chat.map((c) => (
              <div key={c.key}>
                <b>{c.name}:</b> {c.text}
              </div>
            ))}
          </div>
          <input
            style={field}
            placeholder="Сообщение, Enter"
            maxLength={500}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && say()}
          />
        </>
      )}
    </div>
  );
}

/** Кнопка кинозала видна админу и тем, кому он дал доступ. */
export function useCinemaAccess(): boolean {
  const me = useSocial().uid;
  const user = auth.currentUser;
  const owner = user?.email === 'boxtimur003@gmail.com' && user.emailVerified;
  const [invited, setInvited] = useState(false);
  useEffect(() => {
    if (!me) return;
    return onValue(
      ref(rtdb, `watchInvites/${me}`),
      (s) => setInvited(s.exists()),
      () => setInvited(false),
    );
  }, [me]);
  return owner || invited;
}
