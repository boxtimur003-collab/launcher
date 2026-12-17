import { useCallback, useEffect, useRef, useState } from 'react';
import { Modal } from './ui';
import { useLauncher } from '../store';
import {
  LOADERS,
  LOADER_LABEL,
  type ExternalCandidate,
  type LauncherKind,
  type Loader,
  type McVersionInfo,
} from '../../shared/types';

const SOURCES: [LauncherKind, string][] = [
  ['tlauncher', 'TLauncher / .minecraft'],
  ['rich', 'RichLauncher'],
  ['folder', 'Другая папка'],
];

// импорт переживает закрытие окна: помним его, чтобы не запустить второй раз
let pending: Promise<unknown> | null = null;

export function LauncherImportModal(): JSX.Element {
  const L = useLauncher();
  const [kind, setKind] = useState<LauncherKind>('tlauncher');
  const [items, setItems] = useState<ExternalCandidate[] | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [versions, setVersions] = useState<McVersionInfo[]>([]);
  const [busy, setBusy] = useState(false);
  const { toast } = L;
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;
    if (pending) {
      setBusy(true);
      void pending.catch(() => undefined).finally(() => setBusy(false));
    }
    return () => {
      alive.current = false;
    };
  }, []);

  const scan = useCallback(
    async (next: LauncherKind) => {
      setKind(next);
      setItems(null);
      setPicked(new Set());
      try {
        setItems((await window.timor.launchers.scan(next)) ?? []);
      } catch (e) {
        setItems([]);
        toast('error', (e as Error).message);
      }
    },
    [toast],
  );

  useEffect(() => {
    void scan('tlauncher');
    void window.timor.versions
      .minecraft()
      .then(setVersions)
      .catch(() => toast('error', 'Не удалось загрузить список версий.'));
  }, [scan, toast]);

  const patch = (folder: string, p: Partial<ExternalCandidate>): void =>
    setItems((list) => list?.map((i) => (i.folder === folder ? { ...i, ...p } : i)) ?? null);

  const selected = items?.filter((i) => picked.has(i.folder)) ?? [];

  const run = async (): Promise<void> => {
    setBusy(true);
    try {
      const task = window.timor.launchers.importAll(selected);
      pending = task;
      const r = await task;
      await L.refresh();
      const done = r.imported.length + r.updated.length;
      if (done) toast('success', `Перенесено сборок: ${done}.`);
      const problems = [...r.failed.map((f) => `${f.name}: ${f.error}`), ...r.warnings];
      if (problems.length) toast('error', problems.slice(0, 3).join('; '));
      // окно уже свернули в фон: чужое открытое окно не закрываем
      else if (alive.current) L.setModal(null);
    } catch (e) {
      toast('error', (e as Error).message);
    }
    pending = null;
    setBusy(false);
  };

  return (
    <Modal title="Импорт из другого лаунчера" wide onClose={() => L.setModal(null)}>
      <div className="tabs" role="tablist">
        {SOURCES.map(([id, label]) => (
          <button
            key={id}
            role="tab"
            aria-selected={kind === id}
            className={`tab${kind === id ? ' active' : ''}`}
            disabled={busy}
            onClick={() => void scan(id)}
          >
            {label}
          </button>
        ))}
      </div>
      <p className="muted small">
        Отметьте сборки и проверьте версию и загрузчик: они определяются приблизительно. Исходные
        папки не изменяются.
      </p>
      <div className="tab-panel">
        {items === null && <p className="muted">Поиск…</p>}
        {items?.length === 0 && (
          <p className="muted">
            Ничего не найдено. Выберите «Другая папка» и укажите папку с мирами или модами.
          </p>
        )}
        <ul className="list">
          {items?.map((i) => (
            <li key={i.folder}>
              <input
                type="checkbox"
                aria-label={`Импортировать ${i.name}`}
                checked={picked.has(i.folder)}
                onChange={() =>
                  setPicked((p) => {
                    const next = new Set(p);
                    if (!next.delete(i.folder)) next.add(i.folder);
                    return next;
                  })
                }
              />
              <span className="grow" title={i.folder}>
                {i.name}
                <small className="muted">
                  {' '}
                  миров: {i.worlds}, модов: {i.mods}
                  {i.servers ? ', есть серверы' : ''}
                </small>
              </span>
              <select
                aria-label="Версия Minecraft"
                value={i.mcVersion ?? ''}
                onChange={(e) =>
                  patch(i.folder, { mcVersion: e.target.value, loaderVersion: null })
                }
              >
                <option value="" disabled>
                  Версия?
                </option>
                {i.mcVersion && !versions.some((v) => v.id === i.mcVersion) && (
                  <option value={i.mcVersion}>{i.mcVersion}</option>
                )}
                {versions
                  .filter((v) => v.type === 'release' || v.id === i.mcVersion)
                  .map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.id}
                    </option>
                  ))}
              </select>
              <select
                aria-label="Загрузчик"
                value={i.loader}
                onChange={(e) =>
                  patch(i.folder, { loader: e.target.value as Loader, loaderVersion: null })
                }
              >
                {LOADERS.map((l) => (
                  <option key={l} value={l}>
                    {LOADER_LABEL[l]}
                  </option>
                ))}
              </select>
            </li>
          ))}
        </ul>
      </div>
      <div className="row">
        <button
          className="btn primary"
          disabled={busy || selected.length === 0 || selected.some((i) => !i.mcVersion)}
          onClick={() => void run()}
        >
          {busy ? 'Перенос…' : `Импортировать (${selected.length})`}
        </button>
        {busy && (
          <button className="btn" onClick={() => L.setModal(null)}>
            Продолжить в фоне
          </button>
        )}
      </div>
    </Modal>
  );
}
