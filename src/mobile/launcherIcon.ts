import { useSyncExternalStore } from 'react';
import { getLauncherIcon, setLauncherIcon } from './native';
import startupMark from './startup-mark.webp';
import forest from './app-icons/forest.png';
import moon from './app-icons/moon.png';
import sakura from './app-icons/sakura.png';
import aurora from './app-icons/aurora.png';

export const APP_ICONS = [
  { id: 'default', title: 'Классика', image: startupMark },
  { id: 'forest', title: 'Изумруд', image: forest },
  { id: 'moon', title: 'Лунный свет', image: moon },
  { id: 'sakura', title: 'Сакура', image: sakura },
  { id: 'aurora', title: 'Сияние', image: aurora },
] as const;
export type AppIconId = typeof APP_ICONS[number]['id'];
const KEY = 'timor.mobile.launcherIcon';
const valid = (value: unknown): value is AppIconId => APP_ICONS.some(icon => icon.id === value);
const read = (): AppIconId => {
  try { const id = localStorage.getItem(KEY); return valid(id) ? id : 'default'; }
  catch { return 'default'; }
};
let selected = read();
const listeners = new Set<() => void>();
function publish(id: AppIconId): void {
  selected = id;
  try { localStorage.setItem(KEY, id); } catch { /* preference is optional */ }
  for (const listener of listeners) listener();
}
const subscribe = (listener: () => void): (() => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};
const snapshot = (): AppIconId => selected;
export function useLauncherIcon(): typeof APP_ICONS[number] {
  const id = useSyncExternalStore(subscribe, snapshot);
  return APP_ICONS.find(icon => icon.id === id) ?? APP_ICONS[0];
}
// PM is authoritative; cached preference merely avoids a startup flicker. No wait on auth.
let mutation = 0;
export async function syncLauncherIcon(): Promise<boolean> {
  const epoch = mutation;
  try {
    const result = await getLauncherIcon();
    if (!valid(result.id)) return false;
    if (epoch === mutation) publish(result.id);
    return true;
  } catch { return false; }
}
export async function chooseLauncherIcon(id: AppIconId): Promise<void> {
  if (!valid(id)) throw new Error('Неизвестный значок');
  const epoch = ++mutation;
  const result = await setLauncherIcon(id);
  if (result.id !== id) throw new Error('Android не подтвердил смену значка');
  if (epoch === mutation) publish(id);
}
