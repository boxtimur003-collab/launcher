/** Панель звонка в игре: передаёт состояние моду и даёт настроить вид и место. */
import { useEffect, useRef, useState } from 'react';
import { useSocial } from '../social/SocialProvider';
import { useVoice } from '../social/VoiceProvider';

const START = { size: 'medium', x: 0.5, y: 0.02 };
function saved(): typeof START {
  try {
    return { ...START, ...(JSON.parse(localStorage.getItem('callOverlay') ?? '{}') as object) };
  } catch {
    return START;
  }
}

export function CallPublisher(): null {
  const S = useSocial();
  const V = useVoice();
  const now = useRef({ S, V });
  now.current = { S, V };
  useEffect(() => {
    const t = window.setInterval(() => {
      const { S, V } = now.current;
      const people = V.room
        ? [
            { name: S.name, speaking: V.state?.selfSpeaking ?? false },
            ...(V.state?.peers ?? []).map((p) => ({ name: p.name, speaking: p.speaking })),
          ]
        : null;
      const data = { at: Date.now(), title: V.room?.label, muted: V.state?.muted ?? false, people, ...saved() };
      void window.timor.overlay.publish(JSON.stringify(data)).catch(() => undefined);
    }, 500);
    return () => window.clearInterval(t);
  }, []);
  return null;
}

export function OverlaySection(): JSX.Element {
  const [look, setLook] = useState(saved);
  const change = (part: Partial<typeof START>): void => {
    const next = { ...look, ...part };
    setLook(next);
    localStorage.setItem('callOverlay', JSON.stringify(next));
  };
  return (
    <section className="card">
      <h2>Панель звонка в игре</h2>
      <label>
        Вид{' '}
        <select value={look.size} onChange={(e) => change({ size: e.target.value })}>
          <option value="medium">Средний</option>
          <option value="small">Маленький</option>
          <option value="mini">Только говорящие</option>
        </select>
      </label>
      {(['x', 'y'] as const).map((k) => (
        <label key={k}>
          {k === 'x' ? 'Слева направо' : 'Сверху вниз'}{' '}
          <input type="range" min={0} max={1} step={0.01} value={look[k]} onChange={(e) => change({ [k]: Number(e.target.value) })} />
        </label>
      ))}
    </section>
  );
}
