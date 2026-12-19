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

/** Одно вращение кирки в CSS длится 1,4 с: столько заставка держится минимум. */
const MIN_MS = 1400;
const FADE_MS = 450;

/**
 * Заставка при запуске: кирка крутится, пока приложение входит в аккаунт.
 * Когда всё готово, кирка уменьшается, а экран плавно растворяется.
 */
export function Splash({ ready }: { ready: boolean }): JSX.Element | null {
  const [waited, setWaited] = useState(false);
  const [gone, setGone] = useState(false);
  const leaving = ready && waited;

  useEffect(() => {
    const t = window.setTimeout(() => setWaited(true), MIN_MS);
    return () => window.clearTimeout(t);
  }, []);
  useEffect(() => {
    if (!leaving) return;
    const t = window.setTimeout(() => setGone(true), FADE_MS);
    return () => window.clearTimeout(t);
  }, [leaving]);

  if (gone) return null;
  return (
    <div className={`splash${leaving ? ' leaving' : ''}`} role="status" aria-label="Загрузка">
      <div className="pick-stage">
        <Pickaxe />
        <span className="pick-shadow" />
      </div>
    </div>
  );
}
