import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, FolderSearch } from 'lucide-react';
import { Modal } from './ui';
import { useLauncher } from '../store';
import { LOADER_LABEL, type ImportResult, type PrismScan } from '../../shared/types';

// импорт переживает закрытие окна: помним его, чтобы не запустить второй раз
let pending: Promise<ImportResult> | null = null;

export function PrismModal(): JSX.Element {
  const L = useLauncher();
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [picking, setPicking] = useState(false);
  const [choice, setChoice] = useState<{ scan: PrismScan; folders: Set<string> } | null>(null);
  const scan = L.prism;
  const valid = scan?.instances.filter((i) => !i.error && i.mcVersion) ?? [];
  const selected = choice && choice.scan === scan ? valid.filter((i) => choice.folders.has(i.folder)) : valid;
  const allSelected = valid.length > 0 && selected.length === valid.length;
  const partiallySelected = selected.length > 0 && !allSelected;
  const selectAll = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (selectAll.current) selectAll.current.indeterminate = partiallySelected;
  }, [partiallySelected]);

  const chooseFolders = (folders: Set<string>): void => {
    if (scan && !busy && !picking && !pending) setChoice({ scan, folders });
  };
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;
    if (pending) {
      setBusy(true);
      void pending.then(setResult, () => undefined).finally(() => setBusy(false));
    }
    return () => {
      alive.current = false;
    };
  }, []);

  const pick = async (): Promise<void> => {
    if (busy || picking || pending) return;
    setPicking(true);
    try {
      const s = await window.timor.prism.pick();
      if (s) {
        setChoice(null);
        L.setPrism(s);
      }
    } catch (e) {
      L.toast('error', (e as Error).message);
    } finally {
      setPicking(false);
    }
  };

  const run = async (): Promise<void> => {
    if (!scan || busy || picking || pending || selected.length === 0) return;
    setBusy(true);
    try {
      pending = window.timor.prism.importAll({
        ...scan,
        instances: selected,
        groups: scan.groups.filter((g) => selected.some((i) => i.group === g)),
      });
      const r = await pending;
      setResult(r);
      await L.refresh();
      if (!alive.current) {
        const done = r.imported.length + r.updated.length;
        L.toast(
          r.failed.length ? 'error' : 'success',
          `Импорт завершён: перенесено ${done}, ошибок ${r.failed.length}.`,
        );
      }
      if (r.imported.length + r.updated.length > 0) {
        await window.timor.settings.set({ prismBannerDismissed: true }).catch(() => undefined);
      }
    } catch (e) {
      L.toast('error', (e as Error).message);
    } finally {
      pending = null;
      setBusy(false);
    }
  };

  return (
    <Modal
      title="Импорт из Prism Launcher"
      wide
      onClose={() => L.setModal(null)}
      footer={
        result ? (
          <button className="btn primary" onClick={() => L.setModal(null)}>
            Готово
          </button>
        ) : (
          <>
            {busy && (
              <button className="btn" onClick={() => L.setModal(null)}>
                Продолжить в фоне
              </button>
            )}
            <button className="btn" disabled={busy || picking} onClick={() => void pick()}>
              <FolderSearch size={16} /> Выбрать папку вручную
            </button>
            <button
              className="btn primary"
              disabled={busy || picking || selected.length === 0}
              onClick={() => void run()}
            >
              {busy ? 'Импорт…' : `Импортировать ${allSelected ? 'все' : 'выбранные'} (${selected.length})`}
            </button>
          </>
        )
      }
    >
      {!scan && (
        <p className="muted">
          Prism в стандартной папке (%APPDATA%\PrismLauncher) не найден. Выберите папку Prism, папку{' '}
          <code>instances</code> или папку одного инстанса вручную.
        </p>
      )}
      {scan && !result && (
        <>
          <p className="muted">
            Найдено инстансов: {scan.instances.length}. Папка: <code>{scan.instancesDir}</code>
          </p>
          <div className="prism-selection">
            <label className="prism-check-label prism-select-all">
              <input
                ref={selectAll}
                type="checkbox"
                checked={allSelected}
                disabled={busy || picking || valid.length === 0}
                onChange={(e) => chooseFolders(new Set(e.target.checked ? valid.map((i) => i.folder) : []))}
              />
              <b>Выбрать все</b>
            </label>
            <span className="muted small" role="status">Выбрано {selected.length} из {valid.length}</span>
          </div>
          <ul className="prism-list prism-pick-list">
            {scan.instances.map((i) => {
              const unavailable = !!i.error || !i.mcVersion;
              const checked = !unavailable && selected.some((item) => item.folder === i.folder);
              return (
                <li key={i.folder} className={unavailable ? 'bad' : checked ? 'selected' : ''}>
                  <label className="prism-check-label">
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={busy || picking || unavailable}
                      aria-label={i.name}
                      onChange={(e) => {
                        const folders = new Set(selected.map((item) => item.folder));
                        if (e.target.checked) folders.add(i.folder);
                        else folders.delete(i.folder);
                        chooseFolders(folders);
                      }}
                    />
                    <span className="prism-pick-info">
                      <b>{i.name}</b>
                      {i.group && <span className="badge">{i.group}</span>}
                      {unavailable ? (
                        <span className="warn">
                          <AlertTriangle size={14} /> {i.error ?? 'Не удалось определить версию'} — будет пропущен
                        </span>
                      ) : (
                        <span className="muted">
                          {LOADER_LABEL[i.loader]} {i.loaderVersion ?? ''} · Minecraft {i.mcVersion}
                        </span>
                      )}
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
          <p className="muted small">
            Переносится вся игровая папка: серверы, миры, карты и метки миникарт, настройки, моды,
            ресурспаки, скриншоты, а также время игры и иконки. Уже перенесённые сборки не
            дублируются, а дополняются. Файлы Prism не изменяются. Перед переносом закройте игру и
            укажите в настройках тот же ник, что был в Prism.
          </p>
        </>
      )}
      {result && (
        <div className="result">
          <p>
            Импортировано: <b>{result.imported.length}</b>
            {result.imported.length > 0 && ` — ${result.imported.join(', ')}`}
          </p>
          {result.updated.length > 0 && (
            <p>
              Дополнено новыми данными: <b>{result.updated.length}</b> — {result.updated.join(', ')}
            </p>
          )}
          {result.groups.length > 0 && (
            <p>
              Перенесено групп: <b>{result.groups.length}</b> — {result.groups.join(', ')}
            </p>
          )}
          {result.warnings.length > 0 && (
            <>
              <h3>Предупреждения</h3>
              <ul>
                {result.warnings.map((w) => (
                  <li key={w}>{w}</li>
                ))}
              </ul>
            </>
          )}
          {result.failed.length > 0 && (
            <>
              <h3>Не удалось импортировать</h3>
              <ul>
                {result.failed.map((f) => (
                  <li key={f.name}>
                    <b>{f.name}</b>: {f.error}
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      )}
    </Modal>
  );
}
