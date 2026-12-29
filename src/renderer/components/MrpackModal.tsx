import { useState } from 'react';
import { Modal } from './ui';
import { useLauncher } from '../store';
import { allGroupNames } from '../lib/library';
import { LOADER_LABEL } from '../../shared/types';

export function MrpackModal(): JSX.Element {
  const L = useLauncher();
  const pre = L.mrpackPreview;
  const [group, setGroup] = useState<string>('');
  if (!pre) return <></>;

  const groups = allGroupNames(L.instances, L.settings?.groups ?? []);

  // Установка идёт в фоне: прогресс виден внизу, окно закрываем сразу.
  const start = (): void => {
    L.setModal(null);
    L.toast('info', `Установка модпака «${pre.name}» началась…`);
    void window.timor.mrpack
      .import(pre.path, group || null)
      .then(() => L.toast('success', `Модпак «${pre.name}» установлен.`))
      .catch((e: Error) => L.toast('error', e.message, 'import'))
      .finally(() => void L.reloadSettings());
  };

  return (
    <Modal
      title="Установка модпака .mrpack"
      onClose={() => L.setModal(null)}
      footer={
        <>
          <button className="btn" onClick={() => L.setModal(null)}>
            Отмена
          </button>
          <button className="btn primary" onClick={start}>
            Установить
          </button>
        </>
      }
    >
      <div className="mr-preview">
        <h3>
          {pre.name} {pre.versionId && <small className="muted">{pre.versionId}</small>}
        </h3>
        {pre.summary && <p className="muted">{pre.summary}</p>}
        <ul className="kv">
          <li>
            <span>Minecraft</span>
            <b>{pre.mcVersion}</b>
          </li>
          <li>
            <span>Загрузчик</span>
            <b>
              {LOADER_LABEL[pre.loader]} {pre.loaderVersion ?? ''}
            </b>
          </li>
          <li>
            <span>Файлов для скачивания</span>
            <b>{pre.fileCount}</b>
          </li>
          <li>
            <span>Файлов конфигов и ресурсов</span>
            <b>{pre.overridesCount}</b>
          </li>
        </ul>
        <label>
          Группа
          <select value={group} onChange={(e) => setGroup(e.target.value)}>
            <option value="">Без группы</option>
            {groups.map((g) => (
              <option key={g} value={g}>
                {g}
              </option>
            ))}
          </select>
        </label>
        <p className="muted small">
          Будет создан новый инстанс. Файлы скачиваются с проверкой SHA1 только с доверенных
          серверов (Modrinth, GitHub, GitLab).
        </p>
      </div>
    </Modal>
  );
}
