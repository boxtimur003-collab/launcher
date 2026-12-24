import { useState } from 'react';
let seen = false;
const KEY = 'timor.fx.bubbleHintDismissed';
function dismissed(): boolean {
  try { return seen || sessionStorage.getItem(KEY) === '1'; }
  catch { return seen; }
}
export function BubbleHint({ active }: { active: boolean }): JSX.Element | null {
  const [closed, setClosed] = useState(dismissed);
  if (!active || closed) return null;
  return <div className="bubble-hint">
    <small>Пузырьки убегают при приближении курсора. Поймайте быстрым нажатием или касанием.</small>
    <button type="button" className="link" onClick={() => {
      seen = true;
      try { sessionStorage.setItem(KEY, '1'); } catch { /* session-only */ }
      setClosed(true);
    }}>Понятно</button>
  </div>;
}
