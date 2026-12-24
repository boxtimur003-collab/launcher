import { useEffect, useState } from 'react';

/** Алмазная кирка 16×16, как в игре: a, b, c — грани камня от светлой к тёмной, h, g — рукоять. */
const PIXELS = [
  '................',
  '....aaaaaaaa....',
  '..aabbbbbbbbcc..',
  '.aabccchgcccccc.',
  '.aa....hg....cc.',
  '.a.....hg.....c.',
  '.......hg.......',
  '.......hg.......',
  '.......hg.......',
  '.......hg.......',
  '.......hg.......',
  '.......hg.......',
  '.......hg.......',
  '.......hg.......',
  '.......hg.......',
  '.......hg.......',
];
const COLORS: Record<string, string> = {
  a: '#bffff8',
  b: '#2fd0c0',
  c: '#128a85',
  h: '#a8743c',
  g: '#6a431f',
};

export function Pickaxe({ size = 120 }: { size?: number }): JSX.Element {
  return (
    <svg
      className="pickaxe"
      width={size}
      height={size}
      viewBox="0 0 16 16"
      shapeRendering="crispEdges"
      aria-hidden="true"
    >
      {PIXELS.flatMap((row, y) =>
        [...row].map((ch, x) =>
          COLORS[ch] ? <rect key={`${x}-${y}`} x={x} y={y} width="1" height="1" fill={COLORS[ch]} /> : null,
        ),
      )}
    </svg>
  );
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
