import { ConnectionSection } from '../renderer/components/ConnectionSection';
import { useEffect, useState } from 'react';
import { FlipSetting } from '../renderer/components/FlipSetting';
import { SoundCheck } from '../renderer/components/SoundCheck';
import { listAudioDevices, loadAudioPrefs, saveAudioPrefs } from '../renderer/social/audioDevices';
import type { DeviceInfo } from '../renderer/social/model';
import { useSocial } from '../renderer/social/SocialProvider';
import { APP_VERSION, BUILD_REPO } from '../shared/config';
import { cleanupUpdates, installUpdate } from './native';
import { latestApk } from './update';

export function SettingsTab(): JSX.Element {
  const S = useSocial();
  const [mics, setMics] = useState<DeviceInfo[]>([]);
  const [mic, setMic] = useState(() => loadAudioPrefs().mic);
  const [note, setNote] = useState('');

  useEffect(() => {
    void listAudioDevices(true).then((d) => setMics(d.mics));
  }, []);

  const update = async (): Promise<void> => {
    setNote('Проверяю…');
    try {
      const found = await latestApk();
      if (!found) return setNote('У вас последняя версия.');
      setNote(`Скачиваю ${found.version}…`);
      await installUpdate(found.url);
      setNote('');
    } catch (e) {
      setNote((e as Error).message);
    }
  };

  return (
    <div className="scroll">
      <ConnectionSection className="card" />
      <div className="card">
        <h3>Звук</h3>
        <select
          value={mic}
          onChange={(e) => {
            setMic(e.target.value);
            saveAudioPrefs({ ...loadAudioPrefs(), mic: e.target.value });
          }}
        >
          <option value="">Микрофон по умолчанию</option>
          {mics.map((d) => (
            <option key={d.id} value={d.id}>
              {d.label}
            </option>
          ))}
        </select>
        <SoundCheck />
        <FlipSetting />
      </div>
      <div className="card">
        <h3>Обновления</h3>
        <small>Версия {APP_VERSION}</small>
        <button disabled={!BUILD_REPO} onClick={() => void update()}>
          Проверить обновления
        </button>
        <button
          onClick={() =>
            void cleanupUpdates().then(
              (r) => setNote(`Освобождено ${(r.freed / 1048576).toFixed(1)} МБ`),
              () => setNote('Не удалось удалить.'),
            )
          }
        >
          Удалить лишнее
        </button>
        <small>{note}</small>
      </div>
      <button onClick={() => void S.logout()}>Выйти ({S.name})</button>
    </div>
  );
}
