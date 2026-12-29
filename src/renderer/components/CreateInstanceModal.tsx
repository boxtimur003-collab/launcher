import { useEffect, useMemo, useRef, useState } from 'react';
import { Info } from 'lucide-react';
import { ErrorReportActions } from './ErrorReportActions';
import { Modal } from './ui';
import { SettingSwitch } from './SettingSwitch';
import { BuildArtworkPicker } from './BuildArtworkPicker';
import type { BuildArtworkId, BuildIconId } from '../../shared/buildArtwork';
import { useLauncher } from '../store';
import { PartChecks, SourceSelect } from './TransferPicker';
import { DEFAULT_PARTS, LOADERS, LOADER_LABEL, type Loader, type McVersionInfo } from '../../shared/types';

type LoaderResult = {
  loader: Loader;
  mc: string;
  status: 'loading' | 'ready' | 'error';
  versions: string[];
  selected: string;
  error: string;
};

export function CreateInstanceModal(): JSX.Element {
  const L = useLauncher();
  const [versions, setVersions] = useState<McVersionInfo[]>([]);
  const [snapshots, setSnapshots] = useState(false);
  const [mc, setMc] = useState('');
  const [loader, setLoader] = useState<Loader>('vanilla');
  const [loaderResult, setLoaderResult] = useState<LoaderResult | null>(null);
  const [loaderAttempt, setLoaderAttempt] = useState(0);
  const [name, setName] = useState('');
  const [nameTouched, setNameTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const submitting = useRef(false);
  const [error, setError] = useState('');
  const [artwork, setArtwork] = useState<BuildArtworkId | null>(null);
  const [iconArtwork, setIconArtwork] = useState<BuildIconId | null>(null);
  const auto = L.settings?.autoTransfer ? L.settings.baseInstanceId : null;
  const [from, setFrom] = useState(() => (L.instances.some((i) => i.id === auto) ? auto! : ''));
  const [parts, setParts] = useState(L.settings?.transferParts ?? DEFAULT_PARTS);

  useEffect(() => {
    let cancelled = false;
    void window.timor.versions.minecraft().then((v) => {
      if (!cancelled) setVersions(v);
    }, (e: Error) => {
      if (!cancelled) setError(`Не удалось получить список версий: ${e.message}`);
    });
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (loader === 'vanilla' || !mc) {
      setLoaderResult(null);
      return;
    }
    let cancelled = false;
    const request = { loader, mc, versions: [], selected: '' };
    setLoaderResult({ ...request, status: 'loading', error: '' });
    void window.timor.versions.loader(loader, mc).then((list) => {
      if (cancelled) return;
      setLoaderResult(list.length
        ? { loader, mc, status: 'ready', versions: list, selected: list[0], error: '' }
        : { ...request, status: 'error', error: `Для Minecraft ${mc} нет версий ${LOADER_LABEL[loader]}.` });
    }, (e: Error) => {
      if (!cancelled) setLoaderResult({ ...request, status: 'error', error: e.message || 'Не удалось получить версии загрузчика.' });
    });
    return () => { cancelled = true; };
  }, [loader, mc, loaderAttempt]);

  // A list is only valid for the exact Minecraft version and loader that requested it.
  // Vanilla never waits for a canceled mod-loader request.
  const currentLoader = loaderResult?.loader === loader && loaderResult.mc === mc ? loaderResult : null;
  const loadingLoader = loader !== 'vanilla' && !!mc && (!currentLoader || currentLoader.status === 'loading');
  const loaderVersions = currentLoader?.status === 'ready' ? currentLoader.versions : [];
  const loaderVersion = currentLoader?.status === 'ready' ? currentLoader.selected : '';
  const selectLoaderVersion = (selected: string): void => {
    setLoaderResult((previous) => previous?.loader === loader && previous.mc === mc && previous.status === 'ready' && previous.versions.includes(selected)
      ? { ...previous, selected } : previous);
  };

  const shown = useMemo(
    () => versions.filter((v) => v.type === 'release' || (snapshots && v.type === 'snapshot')),
    [versions, snapshots],
  );

  useEffect(() => {
    // The visibility switch may have changed before the version list arrived.
    if (!shown.some((v) => v.id === mc)) setMc(shown[0]?.id ?? '');
  }, [shown, mc]);

  const handleSnapshots = (checked: boolean): void => {
    setSnapshots(checked);
    const visible = versions.filter((v) => v.type === 'release' || (checked && v.type === 'snapshot'));
    if (!visible.some((v) => v.id === mc)) {
      setLoaderResult(null);
      setMc(visible[0]?.id ?? '');
    }
  };

  const autoName = `${LOADER_LABEL[loader]} ${mc}`;
  const finalName = nameTouched ? name : autoName;

  const canCreate = !busy && shown.some((v) => v.id === mc) &&
    (loader === 'vanilla' || (currentLoader?.status === 'ready' && loaderVersions.includes(loaderVersion)));
  const submit = async (): Promise<void> => {
    if (!canCreate || submitting.current) return;
    submitting.current = true;
    setBusy(true);
    setError('');
    try {
      const inst = await window.timor.instances.create({
        name: finalName,
        artwork,
        iconArtwork,
        mcVersion: mc,
        loader,
        loaderVersion: loader === 'vanilla' ? null : loaderVersion,
        transfer: from ? { from, parts } : null,
      });
      await L.refresh();
      L.select(inst.id);
      L.toast('info', `Инстанс «${inst.name}» создан, идёт установка.`);
      L.setModal(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  };

  return (
    <Modal
      title="Новый инстанс"
      onClose={() => L.setModal(null)}
      footer={
        <>
          <button className="btn" onClick={() => L.setModal(null)}>
            Отмена
          </button>
          <button
            className="btn primary"
            disabled={!canCreate}
            onClick={() => void submit()}
          >
            {busy ? 'Создание…' : 'Создать'}
          </button>
        </>
      }
    >
      <div className="form">
        <label>
          Название
          <input
            value={finalName}
            onChange={(e) => {
              setName(e.target.value);
              setNameTouched(true);
            }}
            maxLength={60}
          />
        </label>
        <div className="seg" role="radiogroup" aria-label="Загрузчик">
          {LOADERS.map((l) => (
            <button
              key={l}
              role="radio"
              aria-checked={loader === l}
              className={loader === l ? 'on' : ''}
              onClick={() => { if (l !== loader) { setLoaderResult(null); setLoader(l); setError(''); } }}
              disabled={busy}
            >
              {LOADER_LABEL[l]}
            </button>
          ))}
        </div>
        {loader === 'vanilla' && <p className="vanilla-advisory" role="note"><Info size={16} aria-hidden="true"/><span>Vanilla запускается без изменений. Встроенные звонки, игровые статусы, приглашения в мир и мод скинов внутри Minecraft доступны только с совместимым загрузчиком модов.</span></p>}
        <label>
          Версия Minecraft
          <select value={mc} disabled={busy} onChange={(e) => {
            setLoaderResult(null);
            setMc(e.target.value);
            setError('');
          }}>
            {shown.map((v) => (
              <option key={v.id} value={v.id}>
                {v.id}
              </option>
            ))}
          </select>
        </label>
        <SettingSwitch label="Показывать снапшоты" checked={snapshots} disabled={busy} onChange={handleSnapshots}/>
        {loader !== 'vanilla' && (
          <label>
            Версия {LOADER_LABEL[loader]}
            <select
              value={loaderVersion}
              onChange={(e) => selectLoaderVersion(e.target.value)}
              disabled={busy || loadingLoader || !loaderVersions.length}
            >
              {loadingLoader && <option value="">Загрузка…</option>}
              {!loadingLoader && !loaderVersions.length && <option value="">Нет доступной версии</option>}
              {loaderVersions.map((v) => (
                <option key={v} value={v}>
                  {v}
                </option>
              ))}
            </select>
          </label>
        )}
        {currentLoader?.status === 'error' && <div className="row wrap">
          <p role="alert" className="error-text">{currentLoader.error}</p>
          <ErrorReportActions operation="create" message={currentLoader.error}/>
          <button type="button" className="btn" disabled={busy} onClick={() => {
            setLoaderResult(null);
            setLoaderAttempt((n) => n + 1);
          }}>Повторить загрузку версий</button>
        </div>}
        {L.instances.length > 0 && (
          <label>
            Перенести настройки из сборки
            <SourceSelect value={from} empty="Не переносить" onChange={setFrom} />
          </label>
        )}
        {from && <PartChecks value={parts} onChange={setParts} />}
        <details className="build-appearance-panel">
          <summary>Оформление сборки</summary>
          <p className="muted small">Обложка не обязательна, а значок выбирается отдельно.</p>
          <details><summary>Обложка</summary><BuildArtworkPicker value={artwork} onChange={setArtwork} disabled={busy}/></details>
          <details><summary>Значок</summary><BuildArtworkPicker mode="icon" value={iconArtwork} onChange={setIconArtwork} disabled={busy}/></details>
        </details>
        {error && <div><p role="alert" className="error-text">{error}</p><ErrorReportActions operation="create" message={error}/></div>}
      </div>
    </Modal>
  );
}
