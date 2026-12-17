import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, FolderSearch } from 'lucide-react';
import { Modal } from './ui';
import { useLauncher } from '../store';
import { LOADER_LABEL, type ImportResult } from '../../shared/types';

// импорт переживает закрытие окна: помним его, чтобы не запустить второй раз
let pending: Promise<ImportResult> | null = null;

export function PrismModal(): JSX.Element {
  const L = useLauncher();
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<ImportResult | null>(null);
  const scan = L.prism;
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
    try {
      const s = await window.timor.prism.pick();
      if (s) L.setPrism(s);
    } catch (e) {
      L.toast('error', (e as Error).message);
    }
  };

  const run = async (): Promise<void> => {
    if (!scan) return;
    setBusy(true);
    try {
      pending = window.timor.prism.importAll(scan);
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

  const valid = scan?.instances.filter((i) => !i.error).length ?? 0;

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
            <button className="btn" disabled={busy} onClick={() => void pick()}>
              <FolderSearch size={16} /> Выбрать папку вручную
            </button>
            <button
              className="btn primary"
              disabled={busy || valid === 0}
              onClick={() => void run()}
            >
              {busy ? 'Импорт…' : `Импортировать все (${valid})`}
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
          <ul className="prism-list">
            {scan.instances.map((i) => (
              <li key={i.folder} className={i.error ? 'bad' : ''}>
                <b>{i.name}</b>
                {i.group && <span className="badge">{i.group}</span>}
                {i.error ? (
                  <span className="warn">
                    <AlertTriangle size={14} /> {i.error} — будет пропущен
                  </span>
                ) : (
                  <span className="muted">
                    {LOADER_LABEL[i.loader]} {i.loaderVersion ?? ''} · Minecraft {i.mcVersion}
                  </span>
                )}
              </li>
            ))}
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
