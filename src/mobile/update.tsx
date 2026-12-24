/** Обновление APK: смотрим последний релиз на GitHub; установку подтверждает сам Android. */
import { useEffect, useState } from 'react';
import { APP_VERSION, BUILD_REPO } from '../shared/config';
import { selectAndroidUpdate, type AndroidRelease, type AndroidUpdate } from './updateChannel';
import { installUpdate } from './native';

declare const __BUILD_ANDROID_NEXT__: boolean;
const next = typeof __BUILD_ANDROID_NEXT__ !== 'undefined' && __BUILD_ANDROID_NEXT__;

export async function latestApk(): Promise<AndroidUpdate | null> {
  if (!BUILD_REPO) return null;
  const base = `https://api.github.com/repos/${BUILD_REPO}/releases`;
  if (!next) {
    const r = await fetch(`${base}/latest`).catch(() => null);
    if (!r?.ok) throw new Error('Не удалось проверить. Проверьте интернет.');
    return selectAndroidUpdate([(await r.json()) as AndroidRelease], APP_VERSION, BUILD_REPO, false);
  }
  // Android Next releases carry GitHub’s prerelease isolation flag and are never marked Latest, so legacy Android and
  // Electron cannot mistake them for upgrades. Select the newest exact signed-channel asset.
  const releases: AndroidRelease[] = [];
  for (let page = 1; page <= 3; page++) {
    const r = await fetch(`${base}?per_page=100&page=${page}`).catch(() => null);
    if (!r?.ok) throw new Error('Не удалось проверить. Проверьте интернет.');
    const batch: AndroidRelease[] = await r.json();
    if (!Array.isArray(batch)) throw new Error('Не удалось прочитать список обновлений.');
    releases.push(...batch);
    if (batch.length < 100 || selectAndroidUpdate(releases, '0.0.0', BUILD_REPO, true)) break;
  }
  return selectAndroidUpdate(releases, APP_VERSION, BUILD_REPO, true);
}

export function UpdateBar(): JSX.Element | null {
  const [found, setFound] = useState<AndroidUpdate | null>(null);

  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  const install = (url: string): void => {
    setBusy(true);
    setNote('Скачиваю обновление…');
    installUpdate(url)
      .then(
        () => setNote(''),
        (e: unknown) => setNote((e as Error).message),
      )
      .finally(() => setBusy(false));
  };

  useEffect(() => {
    if (!BUILD_REPO) return;
    const check = (): void => {
      if (document.hidden) return;
      void latestApk().then(setFound).catch(() => undefined);
    };
    check();
    document.addEventListener('visibilitychange', check);
    return () => document.removeEventListener('visibilitychange', check);
  }, []);

  if (!found) return null;
  return (
    <button className="update" disabled={busy} onClick={() => install(found.url)}>
      {note || `Доступна версия ${found.version}. Нажмите, чтобы обновить`}
    </button>
  );
}
