/** Панель текущего звонка: её можно перетащить, уменьшить или оставить только лица говорящих. */
import { useRef, useState, type PointerEvent as Press } from 'react';
import { ChevronDown, ChevronUp, Mic, MicOff, PhoneOff, Settings, Video, VideoOff, Volume2, VolumeX } from 'lucide-react';
import { useSocial } from '../renderer/social/SocialProvider';
import { useVoice } from '../renderer/social/VoiceProvider';
import { Avatar } from '../renderer/components/Avatar';
import { VideoStage } from '../renderer/components/VideoStage';

const SIZES = { medium: 'Средний', small: 'Маленький', mini: 'Только участники' };
type Look = { size: keyof typeof SIZES; x: number; y: number };
const START: Look = { size: 'medium', x: 8, y: 64 };

function saved(): Look {
  try {
    return { ...START, ...(JSON.parse(localStorage.getItem('callLook') ?? '{}') as Partial<Look>) };
  } catch {
    return START;
  }
}

const people = (n: number): string =>
  `${n} ${n % 10 === 1 && n % 100 !== 11 ? 'участник' : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? 'участника' : 'участников'}`;

export function CallBar({ run }: { run(p: Promise<unknown>): void }): JSX.Element | null {
  const S = useSocial();
  const V = useVoice();
  const [look, setLook] = useState(saved);
  const [setup, setSetup] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  if (!V.room) return null;
  const st = V.state;
  const peers = st?.peers ?? [];
  const mini = look.size === 'mini';

  const change = (part: Partial<Look>): void =>
    setLook((old) => {
      const next = { ...old, ...part };
      try {
        localStorage.setItem('callLook', JSON.stringify(next));
      } catch {
        /* без памяти панель просто откроется на прежнем месте */
      }
      return next;
    });

  const drag = (e: Press): void => {
    if ((e.target as Element).closest('button,video') || !box.current) return;
    const r = box.current.getBoundingClientRect();
    const dx = e.clientX - r.left;
    const dy = e.clientY - r.top;
    const move = (m: PointerEvent): void =>
      change({
        x: Math.max(0, Math.min(window.innerWidth - r.width, m.clientX - dx)),
        y: Math.max(0, Math.min(window.innerHeight - r.height, m.clientY - dy)),
      });
    const stop = (): void => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', stop);
      window.removeEventListener('pointercancel', stop);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', stop);
    window.addEventListener('pointercancel', stop);
  };

  const faces = [
    { uid: S.uid ?? '', name: S.name ?? 'Вы', speaking: st?.selfSpeaking ?? false, state: 'connected' },
    ...peers,
  ];

  return (
    <div ref={box} className={`hud ${look.size}`} style={{ left: look.x, top: look.y }} onPointerDown={drag}>
      {!mini && (
        <div className="hud-title">
          <b>{V.calling ? `Звоним: ${V.calling.name}…` : V.room.label}</b>
          <small>{st?.micError || (st ? people(faces.length) : 'Подключение…')}</small>
        </div>
      )}
      <div className="hud-faces">
        {faces.map((f) => (
          <span key={f.uid} className={`hud-face ${f.state}`} title={f.name}>
            <Avatar uid={f.uid} name={f.name} size={look.size === 'medium' ? 44 : 32} speaking={f.speaking} />
          </span>
        ))}
        {mini && (
          <button title="Развернуть" onClick={() => change({ size: 'medium' })}>
            <ChevronUp size={16} />
          </button>
        )}
      </div>
      {!mini && (
        <>
          <div className="hud-tools">
            <button title="Микрофон" className={st?.muted ? 'off' : ''} onClick={V.toggleMute}>
              {st?.muted ? <MicOff /> : <Mic />}
            </button>
            <button title="Звук" className={st?.deafened ? 'off' : ''} onClick={V.toggleDeafen}>
              {st?.deafened ? <VolumeX /> : <Volume2 />}
            </button>
            <button title="Камера" onClick={() => run(V.setVideo(st?.video ? null : 'camera'))}>
              {st?.video ? <Video /> : <VideoOff />}
            </button>
            <button title="Завершить" className="end" onClick={() => run(V.leave())}>
              <PhoneOff />
            </button>
            <button title="Настроить панель" onClick={() => setSetup(!setup)}>
              <Settings />
            </button>
            <button title="Свернуть" onClick={() => change({ size: 'mini' })}>
              <ChevronDown />
            </button>
          </div>
          {setup && (
            <div className="hud-setup">
              {(Object.keys(SIZES) as Look['size'][]).map((k) => (
                <button key={k} className={look.size === k ? 'on' : ''} onClick={() => change({ size: k })}>
                  {SIZES[k]}
                </button>
              ))}
              <button onClick={() => change({ x: START.x, y: START.y })}>Вернуть на место</button>
              <small>Чтобы передвинуть панель, потяните её пальцем.</small>
            </div>
          )}
          <VideoStage />
        </>
      )}
    </div>
  );
}
