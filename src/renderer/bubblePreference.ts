import { useSyncExternalStore } from 'react';
import { isStyleName } from '../shared/styles';
import type { StyleName } from '../shared/types';
import { normalizeFxSpeed, themeFxSpeed } from '../../web/assets/live-fx.mjs';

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


// Motion speed is a per-style preference, stored locally; malformed entries fall back to 1x.
const SPEED_KEY = 'timor.fx.speedByStyle';
let sessionSpeeds: Partial<Record<StyleName, number>> = {};
function speedMap(): Partial<Record<StyleName, number>> {
  try {
    const raw = localStorage.getItem(SPEED_KEY);
    if (!raw) return sessionSpeeds;
    const value: unknown = JSON.parse(raw);
    if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
    return value as Partial<Record<StyleName, number>>;
  } catch {
    return sessionSpeeds;
  }
}
export function getFxSpeed(style: StyleName): number {
  return themeFxSpeed(speedMap(), style);
}
export function setFxSpeed(style: StyleName, value: number): void {
  if (!isStyleName(style)) return;
  sessionSpeeds = { ...speedMap(), [style]: normalizeFxSpeed(value) };
  try { localStorage.setItem(SPEED_KEY, JSON.stringify(sessionSpeeds)); } catch { /* session-only */ }
  window.dispatchEvent(new Event(EVENT));
}
export function useFxSpeed(style: StyleName): readonly [number, (value: number) => void] {
  return [useSyncExternalStore(subscribe, () => getFxSpeed(style), () => 1),
    (value) => setFxSpeed(style, value)] as const;
}

function motionSnapshot(): boolean {
  return typeof window !== 'undefined' && document.documentElement.dataset.motion !== 'off'
    && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}
function subscribeMotion(listener: () => void): () => void {
  const media = window.matchMedia('(prefers-reduced-motion: reduce)');
  const observer = new MutationObserver(listener);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-motion'] });
  media.addEventListener('change', listener);
  return () => { observer.disconnect(); media.removeEventListener('change', listener); };
}
export function useEffectsMotionAllowed(): boolean {
  return useSyncExternalStore(subscribeMotion, motionSnapshot, () => false);
}
