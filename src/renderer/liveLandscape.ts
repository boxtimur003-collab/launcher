/** Local opt-in for a moving landscape, independent of the static and particle preferences. */
import { useEffect, useSyncExternalStore } from 'react';
import { createLocalDecorValue } from '../../web/assets/decor-preferences.mjs';
import { ambientBudget } from './ambientPerformance';
import { landscapeMode } from '../shared/landscapeMode';

const EVENT = 'timor:landscape-preference';
const preference = createLocalDecorValue<boolean>(() => localStorage, 'timor.scene.liveLandscape',
  raw => raw === 'true' ? true : raw === 'false' ? false : undefined, String);

function subscribePreference(listener: () => void): () => void {
  window.addEventListener(EVENT, listener);
  window.addEventListener('storage', listener);
  return () => {
    window.removeEventListener(EVENT, listener);
    window.removeEventListener('storage', listener);
  };
}
export function useLiveLandscape(): readonly [boolean, (value: boolean) => void] {
  const enabled = useSyncExternalStore(subscribePreference, () => preference.get(false), () => false);
  return [enabled, value => {
    preference.set(value === true);
    window.dispatchEvent(new Event(EVENT));
  }] as const;
}

const sceneSnapshot = (): boolean => typeof document !== 'undefined' && document.documentElement.dataset.scene === 'on';
function subscribeScene(listener: () => void): () => void {
  const observer = new MutationObserver(listener);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-scene'] });
  return () => observer.disconnect();
}

/** No loop: the renderer only selects a bundled still or moving SVG on real state changes.
 * The root attributes are presentation-only. Never change call, login or game activity. */
export function mountLandscapeActivity(enabled: boolean, economy: boolean, chatOpen: boolean): () => void {
  const root = document.documentElement;
  if (!enabled) {
    delete root.dataset.liveLandscape;
    return () => undefined;
  }
  const media = window.matchMedia('(prefers-reduced-motion: reduce)');
  const constrained = ambientBudget(navigator.hardwareConcurrency,
    (navigator as Navigator & {deviceMemory?: number}).deviceMemory, 1, 1, 1, economy).constrained;
  let focused = document.hasFocus();
  let disposed = false;
  let generation = 0;
  const update = (): void => {
    const motion = root.dataset.motion !== 'off' && root.dataset.holidayMotion !== 'off' && !media.matches;
    const foreground = focused && !document.hidden && root.dataset.ambientActive !== 'off';
    root.dataset.liveLandscape = landscapeMode(enabled, root.dataset.scene === 'on', constrained, motion, foreground, chatOpen);
  };
  const refresh = (): void => {
    const token = ++generation;
    focused = document.hasFocus();
    update();
    // Native focus can settle after the event. One deferred check, no polling.
    queueMicrotask(() => {
      if (!disposed && generation === token) {
        focused = document.hasFocus();
        update();
      }
    });
  };
  const blur = (): void => { ++generation; focused = false; update(); };
  const observer = new MutationObserver(update);
  observer.observe(root, { attributes: true, attributeFilter: ['data-scene', 'data-motion', 'data-holiday-motion', 'data-ambient-active'] });
  window.addEventListener('focus', refresh);
  window.addEventListener('blur', blur);
  document.addEventListener('visibilitychange', refresh);
  media.addEventListener('change', update);
  update();
  return () => {
    disposed = true; ++generation;
    observer.disconnect();
    window.removeEventListener('focus', refresh);
    window.removeEventListener('blur', blur);
    document.removeEventListener('visibilitychange', refresh);
    media.removeEventListener('change', update);
    delete root.dataset.liveLandscape;
  };
}

/** Called once by the appearance provider in either native shell. A landscape
 * replaces the full-window particle overlay only while the scene is selected;
 * the saved particle and chat preferences are never rewritten. */
export function useLandscapeRuntime(economy: boolean, chatOpen: boolean): boolean {
  const [enabled] = useLiveLandscape();
  const scene = useSyncExternalStore(subscribeScene, sceneSnapshot, () => false);
  useEffect(() => mountLandscapeActivity(enabled, economy, chatOpen), [enabled, economy, chatOpen]);
  return enabled && scene;
}
