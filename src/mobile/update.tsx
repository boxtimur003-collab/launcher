/** Обновление APK: смотрим последний релиз на GitHub; установку подтверждает сам Android. */
import { useEffect, useState } from 'react';
import { APP_VERSION, BUILD_REPO } from '../shared/config';
import { isNewer } from './version';
import { installUpdate } from './native';

interface Release {
  tag_name: string;
  assets: { name: string; browser_download_url: string }[];
}

export async function latestApk(): Promise<{ version: string; url: string } | null> {
  const r = await fetch(`https://api.github.com/repos/${BUILD_REPO}/releases/latest`).catch(() => null);
  if (!r?.ok) throw new Error('Не удалось проверить. Проверьте интернет.');
  const rel = (await r.json()) as Release;
  const apk = rel.assets.find((a) => a.name.endsWith('.apk'));
  const version = rel.tag_name.replace(/^v/, '');
  return apk && isNewer(version, APP_VERSION) ? { version, url: apk.browser_download_url } : null;
}

export function UpdateBar(): JSX.Element | null {
  const [found, setFound] = useState<{ version: string; url: string } | null>(null);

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
      void fetch(`https://api.github.com/repos/${BUILD_REPO}/releases/latest`)
        .then((r) => (r.ok ? (r.json() as Promise<Release>) : null))
        .then((rel) => {
          const apk = rel?.assets.find((a) => a.name.endsWith('.apk'));
          const version = rel?.tag_name.replace(/^v/, '') ?? '';
          if (apk && isNewer(version, APP_VERSION)) {
            setFound({ version, url: apk.browser_download_url });
          }
        })
        .catch(() => undefined);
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
