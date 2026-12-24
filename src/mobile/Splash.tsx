import { useEffect, useState } from 'react';

import startupMark from './startup-mark.webp';

/** Existing launcher identity, optimized for a small screen; no decorative spinner. */
export function Pickaxe({ size = 120 }: { size?: number }): JSX.Element {
  return <img className="pickaxe" src={startupMark} alt="" draggable={false} width={size} height={size} />;
}

/**
 * A short fade only after auth is ready. No artificial hold, spinner remains visible
 * while Firebase restores the account. Reduced-motion mode skips the transition.
 */
export function Splash({ ready }: { ready: boolean }): JSX.Element | null {
  const [gone, setGone] = useState(false);
  useEffect(() => {
    if (!ready) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const t = window.setTimeout(() => setGone(true), reduced ? 0 : 200);
    return () => window.clearTimeout(t);
  }, [ready]);
  if (gone) return null;
  return (
    <div className={`splash${ready ? ' leaving' : ''}`} role="status" aria-label="Подключаем аккаунт">
      <div className="pick-stage">
        <Pickaxe size={84} />
        <b>Тимор лаунчер</b>
        <span className="startup-progress" aria-hidden="true" />
        <small>Подключаем аккаунт…</small>
      </div>
    </div>
  );
}
