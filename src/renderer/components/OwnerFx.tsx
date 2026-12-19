/** Эффекты «событий создателя»: крипер, динамит и разноцветные дожди. Только картинка и короткий звук. */
import { useEffect, useMemo, useRef, useState } from 'react';
import { msgSoundOn } from '../social/ringtone';
import type { EventKind } from '../../shared/owner';

const COLORS = ['#ff5d5d', '#ffd34d', '#5dd6ff', '#7dff6a', '#c77dff', '#ff9ad5'];

const CREEPER = [
  '........',
  '.XX..XX.',
  '.XX..XX.',
  '...XX...',
  '..XXXX..',
  '..XXXX..',
  '..X..X..',
  '........',
];

function audio(): AudioContext | null {
  try {
    return new AudioContext();
  } catch {
    return null;
  }
}

/** Шипение (нарастающий шум) и взрыв (низкий шум с затуханием). Тихо: громкость 0.1. */
function noise(ctx: AudioContext, sec: number, from: number, to: number, freq: number): void {
  const len = Math.floor(ctx.sampleRate * sec);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  const src = ctx.createBufferSource();
  src.buffer = buf;
  const filter = ctx.createBiquadFilter();
  filter.type = from < to ? 'highpass' : 'lowpass';
  filter.frequency.value = freq;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(from, ctx.currentTime);
  gain.gain.linearRampToValueAtTime(to, ctx.currentTime + sec);
  src.connect(filter).connect(gain).connect(ctx.destination);
  src.start();
}

function Rain(props: { glyphs: string[]; count: number }): JSX.Element {
  const items = useMemo(
    () =>
      Array.from({ length: props.count }, (_, i) => ({
        g: props.glyphs[i % props.glyphs.length] as string,
        left: Math.random() * 100,
        delay: Math.random() * 2.5,
        dur: 2.8 + Math.random() * 2.4,
        size: 16 + Math.random() * 22,
        color: COLORS[i % COLORS.length] as string,
      })),
    [props.glyphs, props.count],
  );
  return (
    <>
      {items.map((p, i) => (
        <span
          key={i}
          className="owner-drop"
          style={{
            left: `${p.left}%`,
            animationDelay: `${p.delay}s`,
            animationDuration: `${p.dur}s`,
            fontSize: p.size,
            color: p.color,
          }}
        >
          {p.g}
        </span>
      ))}
    </>
  );
}

function Creeper(): JSX.Element {
  return (
    <svg viewBox="0 0 8 8" width="160" height="160" shapeRendering="crispEdges" aria-hidden>
      <rect width="8" height="8" fill="#4caf50" />
      {[1, 3, 6].map((x) => (
        <rect key={x} x={x} y={(x * 5) % 8} width="1" height="1" fill="#388e3c" />
      ))}
      {CREEPER.flatMap((row, y) =>
        [...row].map((c, x) =>
          c === 'X' ? (
            <rect key={`${x}-${y}`} x={x} y={y} width="1" height="1" fill="#101410" />
          ) : null,
        ),
      )}
    </svg>
  );
}

type Phase = 'in' | 'warn' | 'boom';

export function OwnerFx(props: { kind: EventKind; onDone: () => void }): JSX.Element {
  const { kind, onDone } = props;
  const bomb = kind === 'creeper' || kind === 'tnt';
  const [phase, setPhase] = useState<Phase>('in');
  const [count, setCount] = useState(3);
  const ctx = useRef<AudioContext | null>(null);
  const sound = useRef(msgSoundOn());

  useEffect(() => {
    const timers: number[] = [];
    const at = (ms: number, fn: () => void): void => void timers.push(window.setTimeout(fn, ms));
    if (sound.current) ctx.current = audio();
    if (!bomb) {
      at(6_500, onDone);
    } else if (kind === 'creeper') {
      at(1_600, () => {
        setPhase('warn');
        if (ctx.current) noise(ctx.current, 1.4, 0.01, 0.1, 3000);
      });
      at(3_000, () => {
        setPhase('boom');
        if (ctx.current) noise(ctx.current, 1.2, 0.2, 0, 400);
      });
      at(5_600, onDone);
    } else {
      at(900, () => setCount(2));
      at(1_800, () => setCount(1));
      at(2_700, () => {
        setPhase('boom');
        if (ctx.current) noise(ctx.current, 1.2, 0.2, 0, 400);
      });
      at(5_300, onDone);
    }
    return () => {
      timers.forEach(clearTimeout);
      void ctx.current?.close().catch(() => undefined);
    };
  }, [kind, bomb, onDone]);

  return (
    <div className="owner-fx" aria-hidden>
      {kind === 'confetti' && <Rain glyphs={['■', '●', '▲', '◆']} count={70} />}
      {kind === 'diamonds' && <Rain glyphs={['◆']} count={36} />}
      {kind === 'snow' && <Rain glyphs={['❄', '❅', '•']} count={50} />}
      {bomb && phase !== 'boom' && (
        <button
          className={`owner-bomb ${kind}${phase === 'warn' ? ' warn' : ''}`}
          title="Нажмите, чтобы убрать"
          onClick={onDone}
        >
          {kind === 'creeper' ? (
            <>
              <Creeper />
              {phase === 'warn' && <span className="owner-say">сссссссс…</span>}
            </>
          ) : (
            <>
              <span className="owner-tnt">TNT</span>
              <span className="owner-say">{count}</span>
            </>
          )}
        </button>
      )}
      {bomb && phase === 'boom' && (
        <>
          <div className="owner-flash" />
          <span className="owner-boom">БУМ!</span>
          <Rain glyphs={['■', '●', '▲', '◆']} count={60} />
        </>
      )}
    </div>
  );
}
