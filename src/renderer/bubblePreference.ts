import { useSyncExternalStore } from 'react';

/** An explicit, local opt-in. The native animated style remains the default. */
const KEY = 'timor.fx.bubbleOverride';
const EVENT = 'timor:fx-preference';
let sessionValue = false;
function snapshot(): boolean {
  try {
    const value = localStorage.getItem(KEY);
    return value === null ? sessionValue : value === 'on';
  } catch {
    return sessionValue;
  }
}
function subscribe(listener: () => void): () => void {
  const update = () => listener();
  window.addEventListener(EVENT, update);
  window.addEventListener('storage', update);
  return () => {
    window.removeEventListener(EVENT, update);
    window.removeEventListener('storage', update);
  };
}
export function setBubbleOverride(enabled: boolean): void {
  sessionValue = enabled;
  try { localStorage.setItem(KEY, enabled ? 'on' : 'off'); } catch { /* session-only */ }
  window.dispatchEvent(new Event(EVENT));
}
export function useBubbleOverride(): readonly [boolean, (value: boolean) => void] {
  return [useSyncExternalStore(subscribe, snapshot, () => false), setBubbleOverride] as const;
}
