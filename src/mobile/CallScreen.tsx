/**
 * Экран звонка TimurCalls: тёмный фон, большой аватар, имя и статус по центру,
 * снизу крупные кнопки с подписями (их легко достать большим пальцем) и широкая
 * красная «Завершить». Свернуть звонок можно кнопкой или свайпом вниз.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  HeadphoneOff,
  Headphones,
  Mic,
  MicOff,
  ChevronDown,
  Phone,
  PhoneOff,
  Video,
  VideoOff,
  Volume2,
} from 'lucide-react';
import { useSocial } from '../renderer/social/SocialProvider';
import { useVoice, type IncomingCall } from '../renderer/social/VoiceProvider';
import { Avatar } from '../renderer/components/Avatar';
import { VideoStage } from '../renderer/components/VideoStage';
import { setSpeaker, useCallUiVisible } from './native';
import { clockText, people } from './clock';
import { VideoSetup } from './VideoSetup';

/** Три точки, которые по очереди загораются, как у статуса «Ожидание» в Telegram. */
function Dots(): JSX.Element {
  return (
    <span className="dots" aria-hidden="true">
      <i />
      <i />
      <i />
    </span>
  );
}

/** Круглая кнопка с подписью. `white` — залитая белая, как у включённого пункта в Telegram. */
function Ctl(props: {
  label: string;
  icon: ReactNode;
  white?: boolean;
  end?: boolean;
  accept?: boolean;
  pressed?: boolean;
  onClick(): void;
}): JSX.Element {
  const cls = `round${props.white ? ' white' : ''}${props.end ? ' end' : ''}${props.accept ? ' accept' : ''}`;
  return (
    <div className="ctl">
      <button
        className={cls}
        aria-label={props.label}
        aria-pressed={props.pressed}
        onClick={props.onClick}
      >
        {props.icon}
      </button>
      <span>{props.label}</span>
    </div>
  );
}

export function CallScreen({ run }: { run(p: Promise<unknown>): void }): JSX.Element | null {
  const S = useSocial();
  const V = useVoice();
  const roomKey = V.room ? `${V.room.gid}/${V.room.cid}` : '';
  const isDm = V.room?.gid === 'dm';
  const st = V.state;
  const peers = st?.peers ?? [];
  const connected = peers.some((p) => p.state === 'connected');

  // в личном звонке открываем экран сразу, в голосовом канале он сворачивается: из канала удобно писать в чат
  const [min, setMin] = useState(false);
  const [speaker, setSpeakerOn] = useState(true);
  const [setup, setSetup] = useState(false);
  const [since, setSince] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());
  // свайп вниз по верхней части сворачивает звонок
  const swipe = useRef<number | null>(null);

  useEffect(() => {
    setMin(Boolean(roomKey) && !isDm);
    setSetup(false);
    setSince(null);
    setSpeakerOn(true);
    if (roomKey) void setSpeaker(true);
  }, [roomKey, isDm]);

  // отсчёт времени начинается, когда собеседник действительно на связи
  useEffect(() => {
    if (connected) setSince((old) => old ?? Date.now());
  }, [connected, roomKey]);

  useEffect(() => {
    if (since === null) return;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [since]);

  // кнопка «назад» на телефоне сворачивает звонок, а не закрывает чат под ним
  const open = Boolean(roomKey) && !min && !setup;
  useCallUiVisible(false, Boolean(roomKey) && !min);
  useEffect(() => {
    if (!open) return;
    const onBack = (e: Event): void => {
      e.preventDefault();
      e.stopImmediatePropagation();
      setMin(true);
    };
    window.addEventListener('timor-back', onBack, { capture: true });
    return () => window.removeEventListener('timor-back', onBack, { capture: true });
  }, [open]);

  if (!V.room) return null;

  const clock = since === null ? '' : clockText(Math.max(0, Math.floor((now - since) / 1000)));
  const peerUid = V.calling?.uid ?? peers[0]?.uid;
  const title = V.calling?.name ?? V.room.label;
  const allFailed = peers.length > 0 && peers.every((p) => p.state === 'failed');

  let status: ReactNode;
  if (st?.micError) status = st.micError;
  else if (V.calling && peers.length === 0)
    status = (
      <>
        Вызов <Dots />
      </>
    );
  else if (!st || (V.joining && peers.length === 0))
    status = (
      <>
        Подключение <Dots />
      </>
    );
  else if (allFailed) status = 'Нет связи';
  else if (isDm)
    status = connected ? (
      clock
    ) : (
      <>
        Соединение <Dots />
      </>
    );
  else if (peers.length === 0) status = 'Вы одни в канале';
  else
    status = connected ? (
      `${clock} · ${people(peers.length + 1)}`
    ) : (
      <>
        Соединение <Dots />
      </>
    );

  const video = Boolean(st?.video) || peers.some((p) => p.video);
  const live = connected && !st?.micError;

  if (min) {
    return (
      <button className={`call-pill${live ? ' live' : ''}`} onClick={() => setMin(false)}>
        <Phone size={16} />
        <b>{title}</b>
        <span>{clock || 'Вернуться'}</span>
      </button>
    );
  }

  const faces = [
    {
      uid: S.uid ?? '',
      name: S.name ?? 'Вы',
      speaking: st?.selfSpeaking ?? false,
      state: 'connected',
    },
    ...peers,
  ];
  const talking = isDm ? (peers[0]?.speaking ?? false) : faces.some((f) => f.speaking);
  const toggleSpeaker = (): void => {
    setSpeakerOn(!speaker);
    void setSpeaker(!speaker);
  };

  return (
    <div
      className={`call${live ? ' live' : ''}${video ? ' has-video' : ''}`}
      role="dialog"
      aria-modal="true"
      aria-label="Звонок"
    >
      <div
        className="call-top"
        onTouchStart={(e) => {
          swipe.current = e.touches[0]?.clientY ?? null;
        }}
        onTouchEnd={(e) => {
          const from = swipe.current;
          swipe.current = null;
          const to = e.changedTouches[0]?.clientY;
          if (from !== null && to !== undefined && to - from > 60) setMin(true);
        }}
      >
        <button className="icon" aria-label="Свернуть" onClick={() => setMin(true)}>
          <ChevronDown />
        </button>
        <span className="call-grab" aria-hidden="true" />
        <span className="call-top-gap" />
      </div>

      <div className="call-body">
        <div
          className={`call-hero${V.calling && peers.length === 0 ? ' ring' : ''}${talking ? ' talk' : ''}`}
        >
          {isDm ? (
            <span className="call-avatar">
              <Avatar uid={peerUid} name={title} size={video ? 72 : 148} />
            </span>
          ) : (
            <Headphones className="call-group-icon" size={video ? 28 : 40} />
          )}
          <h1>{title}</h1>
          <p className="call-status">{status}</p>
        </div>

        {!isDm && (
          <div className="call-grid">
            {faces.map((f) => (
              <div key={f.uid} className={`call-member${f.speaking ? ' speaking' : ''} ${f.state}`}>
                <Avatar uid={f.uid} name={f.name} size={video ? 52 : 76} />
                <small>{f.uid === S.uid ? 'Вы' : f.name}</small>
              </div>
            ))}
          </div>
        )}

        {video && (
          <div className="call-video">
            <VideoStage arranged />
          </div>
        )}
      </div>

      {setup && <VideoSetup onClose={() => setSetup(false)} />}

      <div className="call-actions">
        <div className="call-row">
          <Ctl
            label="Динамик"
            icon={<Volume2 />}
            white={speaker}
            pressed={speaker}
            onClick={toggleSpeaker}
          />
          <Ctl
            label={st?.video ? 'Выкл. видео' : 'Вкл. видео'}
            icon={st?.video ? <Video /> : <VideoOff />}
            white={Boolean(st?.video)}
            pressed={Boolean(st?.video)}
            onClick={() => (st?.video ? run(V.setVideo(null)) : setSetup(true))}
          />
          <Ctl
            label={st?.muted ? 'Вкл. звук' : 'Выкл. звук'}
            icon={st?.muted ? <MicOff /> : <Mic />}
            white={Boolean(st?.muted)}
            pressed={Boolean(st?.muted)}
            onClick={V.toggleMute}
          />
          {!isDm && (
            <Ctl
              label={st?.deafened ? 'Слушать' : 'Не слышу'}
              icon={st?.deafened ? <HeadphoneOff /> : <Headphones />}
              white={Boolean(st?.deafened)}
              pressed={Boolean(st?.deafened)}
              onClick={V.toggleDeafen}
            />
          )}
        </div>
        <button className="call-end" aria-label="Завершить звонок" onClick={() => run(V.leave())}>
          <PhoneOff />
          <span>Завершить</span>
        </button>
      </div>
    </div>
  );
}

/** Входящий звонок в том же стиле: отклонить слева, ответить справа. */
export function IncomingScreen({ run }: { run(p: Promise<unknown>): void }): JSX.Element | null {
  const V = useVoice();
  const c: IncomingCall | undefined = V.incoming[0];
  useCallUiVisible(true, Boolean(c));
  if (!c) return null;
  return (
    <div className="call incoming-call" role="alertdialog" aria-modal="true" aria-label="Входящий звонок">
      <div className="call-top" />
      <div className="call-body">
        <div className="call-hero ring">
          <span className="call-avatar">
            <Avatar uid={c.from} name={c.name} size={148} />
          </span>
          <h1>{c.name}</h1>
          <p className="call-status">Входящий звонок</p>
        </div>
      </div>
      <div className="call-actions two">
        <div className="call-row">
          <Ctl label="Отклонить" icon={<PhoneOff />} end onClick={() => run(V.decline(c))} />
          <Ctl label="Ответить" icon={<Phone />} accept onClick={() => run(V.accept(c))} />
        </div>
      </div>
    </div>
  );
}
