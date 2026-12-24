import { useEffect, useMemo, useState } from 'react';
import { Info } from 'lucide-react';
import { Modal } from './ui';
import { BuildArtworkPicker } from './BuildArtworkPicker';
import type { BuildArtworkId } from '../../shared/buildArtwork';
import { useLauncher } from '../store';
import { PartChecks, SourceSelect } from './TransferPicker';
import { DEFAULT_PARTS, LOADERS, LOADER_LABEL, type Loader, type McVersionInfo } from '../../shared/types';

export function CreateInstanceModal(): JSX.Element {
  const L = useLauncher();
  const [versions, setVersions] = useState<McVersionInfo[]>([]);
  const [snapshots, setSnapshots] = useState(false);
  const [mc, setMc] = useState('');
  const [loader, setLoader] = useState<Loader>('vanilla');
  const [loaderVersions, setLoaderVersions] = useState<string[]>([]);
  const [loaderVersion, setLoaderVersion] = useState('');
  const [name, setName] = useState('');
  const [nameTouched, setNameTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [loadingLoader, setLoadingLoader] = useState(false);
  const [error, setError] = useState('');
  const [artwork, setArtwork] = useState<BuildArtworkId | null>(null);
  const [iconArtwork, setIconArtwork] = useState<BuildArtworkId | null>(null);
  const auto = L.settings?.autoTransfer ? L.settings.baseInstanceId : null;
  const [from, setFrom] = useState(() => (L.instances.some((i) => i.id === auto) ? auto! : ''));
  const [parts, setParts] = useState(L.settings?.transferParts ?? DEFAULT_PARTS);

  useEffect(() => {
    window.timor.versions
      .minecraft()
      .then((v) => {
        setVersions(v);
        const first = v.find((x) => x.type === 'release');
        if (first) setMc(first.id);
      })
      .catch((e: Error) => setError(`Не удалось получить список версий: ${e.message}`));
  }, []);

  useEffect(() => {
    if (loader === 'vanilla' || !mc) {
      setLoaderVersions([]);
      setLoaderVersion('');
      return;
    }
    let cancelled = false;
    setLoadingLoader(true);
    setError('');
    window.timor.versions
      .loader(loader, mc)
      .then((list) => {
        if (cancelled) return;
        setLoaderVersions(list);
        setLoaderVersion(list[0] ?? '');
        if (list.length === 0) setError(`Для Minecraft ${mc} нет версий ${LOADER_LABEL[loader]}.`);
      })
      .catch((e: Error) => !cancelled && setError(e.message))
      .finally(() => !cancelled && setLoadingLoader(false));
    return () => {
      cancelled = true;
    };
  }, [loader, mc]);

  const shown = useMemo(
    () => versions.filter((v) => v.type === 'release' || (snapshots && v.type === 'snapshot')),
    [versions, snapshots],
  );

  const autoName = `${LOADER_LABEL[loader]} ${mc}`;
  const finalName = nameTouched ? name : autoName;

  const submit = async (): Promise<void> => {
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
            disabled={busy || !mc || loadingLoader || (loader !== 'vanilla' && !loaderVersion)}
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
              onClick={() => setLoader(l)}
            >
              {LOADER_LABEL[l]}
            </button>
          ))}
        </div>
        {loader === 'vanilla' && <p className="vanilla-advisory" role="note"><Info size={16} aria-hidden="true"/><span>Vanilla запускается без изменений. Встроенные звонки, игровые статусы, приглашения в мир и мод скинов внутри Minecraft доступны только с совместимым загрузчиком модов.</span></p>}
        <label>
          Версия Minecraft
          <select value={mc} onChange={(e) => setMc(e.target.value)}>
            {shown.map((v) => (
              <option key={v.id} value={v.id}>
                {v.id}
              </option>
            ))}
          </select>
        </label>
        <label className="check">
          <input
            type="checkbox"
            checked={snapshots}
            onChange={(e) => setSnapshots(e.target.checked)}
          />
          Показывать снапшоты
        </label>
        {loader !== 'vanilla' && (
          <label>
            Версия {LOADER_LABEL[loader]}
            <select
              value={loaderVersion}
              onChange={(e) => setLoaderVersion(e.target.value)}
              disabled={loadingLoader}
            >
              {loadingLoader && <option>Загрузка…</option>}
              {loaderVersions.map((v) => (
                <option key={v} value={v}>
                  {v}
                </option>
              ))}
            </select>
          </label>
        )}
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
        {error && <p className="error-text">{error}</p>}
      </div>
    </Modal>
  );
}
