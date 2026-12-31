import { useCallback, useEffect, useRef, useState } from 'react';
import { Archive, Copy, FolderOpen, Star, Trash2 } from 'lucide-react';
import { Modal, formatBytes } from './ui';
import { ModRemoveControl } from './ModRemoveControl';
import { Fold } from './Fold';
import { BuildShareDialog } from './BuildShareDialog';
import { useLauncher } from '../store';
import { InstanceIcon } from './InstanceArtwork';
import { BuildArtworkPicker } from './BuildArtworkPicker';
import type { BuildArtworkId, BuildIconId } from '../../shared/buildArtwork';
import { PartChecks, SourceSelect } from './TransferPicker';
import { DEFAULT_PARTS } from '../../shared/types';
import {deriveInstanceLoaderSelection, type InstanceLoaderResult} from '../../shared/instanceLoaderGuard';
import {
  LOADERS,
  LOADER_LABEL,
  type Instance,
  type Loader,
  type McVersionInfo,
  type ModFile,
  type ScreenshotInfo,
  type ServerEntry,
  type WorldInfo,
} from '../../shared/types';

type Tab = 'general' | 'mods' | 'worlds' | 'servers' | 'shots' | 'log';

const TABS: [Tab, string][] = [
  ['general', 'Основное'],
  ['mods', 'Моды'],
  ['worlds', 'Миры'],
  ['servers', 'Серверы'],
  ['shots', 'Скриншоты'],
  ['log', 'Консоль'],
];

/** Выполняет действие и показывает ошибку, если она случилась. */
function useAct(): (fn: () => Promise<unknown>) => Promise<void> {
  const { toast } = useLauncher();
  return useCallback(
    async (fn) => {
      try {
        await fn();
      } catch (e) {
        toast('error', (e as Error).message);
      }
    },
    [toast],
  );
}

/** Загружает список и даёт перечитать его после изменений. */
function useList<T>(load: () => Promise<T[]>): [T[] | null, () => Promise<void>] {
  const [items, setItems] = useState<T[] | null>(null);
  const act = useAct();
  const loader = useRef(load);
  const reload = useCallback(
    () =>
      act(async () => {
        setItems(await loader.current());
      }),
    [act],
  );
  useEffect(() => {
    void reload();
  }, [reload]);
  return [items, reload];
}

export function InstanceModal(): JSX.Element | null {
  const L = useLauncher();
  const [tab, setTab] = useState<Tab>('general');
  const inst = L.instances.find((i) => i.id === L.detailsId);
  if (!inst) return null;
  const running = L.running.has(inst.id);

  return (
    <Modal title={inst.name} wide onClose={() => L.openDetails(null)}>
      <div className="tabs instance-tabs" role="tablist">
        {TABS.map(([id, label]) => (
          <button
            key={id}
            role="tab"
            aria-selected={tab === id}
            className={`tab${tab === id ? ' active' : ''}`}
            onClick={() => setTab(id)}
          >
            {label}
          </button>
        ))}
      </div>
      {running && tab !== 'log' && (
        <p className="muted small">Игра запущена: изменения доступны после её закрытия.</p>
      )}
      <div className="tab-panel instance-tab-panel" key={inst.id}>
        {tab === 'general' && <General inst={inst} running={running} />}
        {tab === 'mods' && <Mods inst={inst} running={running} />}
        {tab === 'worlds' && <Worlds inst={inst} running={running} />}
        {tab === 'servers' && <Servers inst={inst} running={running} />}
        {tab === 'shots' && <Screenshots inst={inst} />}
        {tab === 'log' && <Console inst={inst} />}
      </div>
    </Modal>
  );
}

interface TabProps {
  inst: Instance;
  running: boolean;
}

function General({ inst, running }: TabProps): JSX.Element {
  const L = useLauncher();
  const act = useAct();
  const [name, setName] = useState(inst.name);
  const [mc, setMc] = useState(inst.mcVersion);
  const [loader, setLoader] = useState<Loader>(inst.loader);
  const [ram, setRam] = useState(inst.ramMb ? String(inst.ramMb) : '');
  const [jvm, setJvm] = useState(inst.jvmArgs ?? '');
  const [versions, setVersions] = useState<McVersionInfo[]>([]);
  const [loaderResult, setLoaderResult] = useState<InstanceLoaderResult | null>(null);
  const [loaderAttempt, setLoaderAttempt] = useState(0);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const [busy, setBusy] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [showArtwork, setShowArtwork] = useState(false);
  const [artBusy, setArtBusy] = useState(false);

  useEffect(() => {
    void act(async () => setVersions(await window.timor.versions.minecraft()));
  }, [act]);

  useEffect(() => {
    if (loader === 'vanilla' || !mc) {
      setLoaderResult(null);
      return;
    }
    let stale = false;
    const request = { loader, mc, versions: [], selected: '' };
    setLoaderResult({ ...request, status: 'loading', error: '' });
    void window.timor.versions.loader(loader, mc).then((list) => {
      if (stale) return;
      // Preserve the saved version only for its original pair. It may no longer be
      // offered by metadata, but unrelated settings must still be editable offline.
      const saved = loader === inst.loader && mc === inst.mcVersion ? (inst.loaderVersion ?? '') : '';
      setLoaderResult(list.length
        ? { loader, mc, status: 'ready', versions: list, selected: saved || list[0], error: '' }
        : { ...request, status: 'error', error: `Для Minecraft ${mc} нет версий ${LOADER_LABEL[loader]}.` });
    }, (e: unknown) => {
      if (!stale) setLoaderResult({ ...request, status: 'error', error: e instanceof Error ? e.message : 'Не удалось получить версии загрузчика.' });
    });
    return () => { stale = true; };
  }, [loader, mc, loaderAttempt, inst.loader, inst.mcVersion, inst.loaderVersion]);

  const {originalLoaderVersion,currentLoader,loadingLoader,loaderVersions,loaderVersion,loaderValid} =
    deriveInstanceLoaderSelection(inst, loader, mc, loaderResult);
  const selectLoaderVersion = (selected: string): void => {
    setLoaderResult((previous) => previous?.loader === loader && previous.mc === mc && previous.status === 'ready' &&
      (previous.versions.includes(selected) || selected === originalLoaderVersion)
      ? { ...previous, selected } : previous);
  };
  const canSave = !running && !saving && !!mc && loaderValid;

  const versionChanged =
    mc !== inst.mcVersion ||
    loader !== inst.loader ||
    (loader !== 'vanilla' && loaderVersion !== (inst.loaderVersion ?? ''));

  const save = (): Promise<void> => {
    if (!canSave || savingRef.current) return Promise.resolve();
    savingRef.current = true;
    setSaving(true);
    return act(async () => {
      // перед сменой версии сохраняем копии миров: понижение версии может их испортить
      if (versionChanged) {
        for (const w of await window.timor.instance.worlds(inst.id)) {
          await window.timor.instance.backupWorld(inst.id, w.dirName);
        }
      }
      await window.timor.instance.update(inst.id, {
        name,
        mcVersion: mc,
        loader,
        loaderVersion: loader === 'vanilla' ? null : loaderVersion,
        ramMb: ram ? Math.max(512, Number(ram)) : null,
        jvmArgs: jvm,
      });
      await L.refresh();
      L.toast('success', 'Сохранено.');
    }).finally(() => { savingRef.current = false; setSaving(false); });
  };

  const sync = async (pick: boolean): Promise<void> => {
    setBusy(true);
    await act(async () => {
      const r = await window.timor.instance.sync(inst.id, pick);
      if (!r) return;
      await L.refresh();
      if (r.errors.length) L.toast('error', `Не скопировано: ${r.errors.slice(0, 3).join('; ')}`);
      else L.toast('success', `Перенос завершён. Скопировано файлов: ${r.copied}.`);
    });
    setBusy(false);
  };

  const hours = ((inst.playSeconds ?? 0) / 3600).toFixed(1);
  const knownMc = versions.filter((v) => v.type === 'release' || v.id === inst.mcVersion);

  return (
    <div className="stack instance-stack">
      <div className="row build-appearance-row">
        <InstanceIcon instance={inst} size={56} />
        <button className="btn" type="button" aria-expanded={showArtwork} onClick={() => setShowArtwork(v => !v)}>
          {showArtwork ? 'Скрыть рисунки' : 'Сменить оформление'}
        </button>
        <span className="muted small">Наиграно: {hours} ч.</span>
      </div>
      {showArtwork && <section className="build-appearance-panel" aria-label="Оформление сборки">
          <h3>Оформление сборки</h3>
          <p className="muted small">Обложка не обязательна. Значок и обложка независимы; свой файл сохраняется.</p>
          <details><summary>Обложка</summary><BuildArtworkPicker value={inst.artwork ?? null} disabled={artBusy} onChange={(artwork: BuildArtworkId | null) => {
            if ((inst.artwork ?? null) === artwork) return;
            setArtBusy(true);
            void act(async () => { await window.timor.instance.setArtwork(inst.id, artwork); await L.refresh(); }).finally(() => setArtBusy(false));
          }}/></details>
          <details><summary>Значок</summary><BuildArtworkPicker mode="icon" value={inst.iconArtwork ?? null} disabled={artBusy} onChange={(artwork: BuildIconId | null) => {
            if ((inst.iconArtwork ?? null) === artwork) return;
            setArtBusy(true);
            void act(async () => { await window.timor.instance.setIconArtwork(inst.id, artwork); await L.refresh(); }).finally(() => setArtBusy(false));
          }}/></details>
          <div className="row build-appearance-actions">
            <button type="button" className="btn" disabled={artBusy} onClick={() => {
              setArtBusy(true); void act(async () => { await window.timor.instance.pickIcon(inst.id); await L.refresh(); }).finally(() => setArtBusy(false));
            }}>Загрузить свою иконку</button>
            {inst.icon && inst.iconArtwork && <button type="button" className="btn" disabled={artBusy} onClick={() => {
              setArtBusy(true); void act(async () => { await window.timor.instance.setIconArtwork(inst.id, null); await L.refresh(); }).finally(() => setArtBusy(false));
            }}>Вернуть свою иконку</button>}
            {inst.icon && !inst.iconArtwork && <button type="button" className="btn" disabled={artBusy} onClick={() => {
              setArtBusy(true); void act(async () => { await window.timor.instance.resetIcon(inst.id); await L.refresh(); }).finally(() => setArtBusy(false));
            }}>Убрать свою иконку</button>}
          </div>
        </section>}
      <label className="field">
        Название
        <input value={name} disabled={saving} onChange={(e) => setName(e.target.value)} />
      </label>
      <div className="row">
        <label className="field">
          Minecraft
          <select value={mc} disabled={saving} onChange={(e) => { if (e.target.value !== mc) { setLoaderResult(null); setMc(e.target.value); } }}>
            {!knownMc.some((v) => v.id === mc) && <option value={mc}>{mc}</option>}
            {knownMc.map((v) => (
              <option key={v.id} value={v.id}>
                {v.id}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          Загрузчик
          <select value={loader} disabled={saving} onChange={(e) => { if (e.target.value !== loader) { setLoaderResult(null); setLoader(e.target.value as Loader); } }}>
            {LOADERS.map((l) => (
              <option key={l} value={l}>
                {LOADER_LABEL[l]}
              </option>
            ))}
          </select>
        </label>
        {loader !== 'vanilla' && (
          <label className="field">
            Версия загрузчика
            <select value={loaderVersion} disabled={saving || loadingLoader || !loaderVersions.length} onChange={(e) => selectLoaderVersion(e.target.value)}>
              {loaderVersion && !loaderVersions.includes(loaderVersion) && <option value={loaderVersion}>{loaderVersion}</option>}
              {loadingLoader && <option value="">Загрузка…</option>}
              {!loadingLoader && !loaderVersions.length && !loaderVersion && <option value="">Нет доступной версии</option>}
              {loaderVersions.map((v) => (
                <option key={v} value={v}>
                  {v}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      {loader !== 'vanilla' && currentLoader?.status === 'error' && <div className="row wrap">
        <p role="alert" className="error-text">{currentLoader.error}</p>
        <button type="button" className="btn" disabled={saving} onClick={() => { setLoaderResult(null); setLoaderAttempt(n => n + 1); }}>Повторить загрузку версий</button>
      </div>}
      {versionChanged && (
        <p className="muted small">
          Новая версия скачается при запуске. Перед сменой будут сделаны копии миров.
        </p>
      )}
      <Fold title="Производительность" hint="Память и аргументы Java">
      <div className="row">
        <label className="field">
          Память, МБ (пусто — из общих настроек)
          <input
            type="number"
            min={512}
            step={512}
            value={ram}
            disabled={saving}
            onChange={(e) => setRam(e.target.value)}
          />
        </label>
        <label className="field grow">
          Аргументы Java
          <input value={jvm} disabled={saving} onChange={(e) => setJvm(e.target.value)} />
        </label>
      </div>
      </Fold>
      <div className="row instance-primary-actions">
        <button className="btn primary" disabled={!canSave} onClick={() => void save()}>
          {saving ? 'Сохранение…' : 'Сохранить'}
        </button>
        <button
          className="btn"
          disabled={running}
          onClick={() =>
            void act(async () => {
              await window.timor.instance.duplicate(inst.id);
              await L.refresh();
              L.toast('success', 'Копия создана.');
            })
          }
        >
          <Copy size={15} /> Сделать копию сборки
        </button>
      </div>

      <Fold title="Перенос управления" hint="Настройки другой сборки">
        <TransferBlock inst={inst} running={running} />
      </Fold>

      <Fold title="Поделиться и быстрый доступ" hint="Экспорт / закрепление">
      <p className="muted small">Сохранить файл сборки или отправить карточку с точным составом в чат.</p>
      <button className="btn" disabled={running || busy} onClick={() => setSharing(true)}>Поделиться сборкой</button>
      {sharing && <BuildShareDialog inst={inst} close={() => setSharing(false)} />}
      <button className="btn" aria-pressed={L.settings?.pinnedInstanceIds?.includes(inst.id) ?? false}
        onClick={() => {
          const pinned = new Set(L.settings?.pinnedInstanceIds ?? []);
          if (pinned.has(inst.id)) pinned.delete(inst.id); else pinned.add(inst.id);
          void L.updateSettings({ pinnedInstanceIds: [...pinned] });
        }}><Star size={15} />{L.settings?.pinnedInstanceIds?.includes(inst.id) ? 'Убрать из быстрого доступа' : 'Закрепить для быстрого запуска'}</button>

      </Fold>
      <Fold title="Импорт из прежнего лаунчера" hint="Миры, серверы, настройки">
      <p className="muted small">
        Докопирует серверы, миры, карты и настройки. Если мир там новее, здешний уйдёт в
        timor-backups. Уже имеющийся набор модов не меняется.
      </p>
      <div className="row">
        <button className="btn" disabled={running || busy} onClick={() => void sync(false)}>
          {busy ? 'Перенос…' : 'Перенести данные'}
        </button>
        <button className="btn" disabled={running || busy} onClick={() => void sync(true)}>
          Выбрать другую папку
        </button>
      </div>
      </Fold>
    </div>
  );
}

function TransferBlock({ inst, running }: TabProps): JSX.Element {
  const L = useLauncher();
  const act = useAct();
  const base = L.settings?.baseInstanceId;
  const [from, setFrom] = useState(base && base !== inst.id && L.instances.some((i) => i.id === base) ? base : '');
  const [parts, setParts] = useState(L.settings?.transferParts ?? DEFAULT_PARTS);
  const [busy, setBusy] = useState(false);
  return (
    <>
      <label className="field">
        Из какой сборки
        <SourceSelect value={from} skip={inst.id} empty="Выберите сборку" onChange={setFrom} />
      </label>
      <PartChecks value={parts} onChange={setParts} />
      <div className="row">
        <button
          className="btn"
          disabled={running || busy || !from || !Object.values(parts).some(Boolean)}
          onClick={() => {
            setBusy(true);
            void act(async () => {
              const r = await window.timor.instance.transfer(inst.id, from, parts);
              if (r.warnings.length) L.toast('error', r.warnings.join(' '));
              else L.toast('success', `Перенесено: ${r.done.join(', ') || 'нечего'}.`);
            }).finally(() => setBusy(false));
          }}
        >
          {busy ? 'Перенос…' : 'Перенести'}
        </button>
      </div>
    </>
  );
}

function OpenFolder({ id, sub }: { id: string; sub: string }): JSX.Element {
  const act = useAct();
  return (
    <button className="btn" onClick={() => void act(() => window.timor.instance.openSub(id, sub))}>
      <FolderOpen size={15} /> Открыть папку
    </button>
  );
}

function Mods({ inst, running }: TabProps): JSX.Element {
  const L = useLauncher();
  const act = useAct();
  const [mods, reload] = useList<ModFile>(() => window.timor.modrinth.listMods(inst.id));
  const [busy, setBusy] = useState(false);

  const run = async (fn: () => Promise<unknown>): Promise<void> => {
    setBusy(true);
    await act(fn);
    setBusy(false);
  };

  return (
    <div className="stack">
      <div className="row">
        <button
          className="btn primary"
          onClick={() => {
            L.openDetails(null);
            L.openMods(inst.id);
          }}
        >
          Открыть Modrinth
        </button>
        <OpenFolder id={inst.id} sub="mods" />
      </div>
      <p className="muted small">Поиск, установка и обновления модов находятся в Modrinth.</p>
      {mods?.length === 0 && <p className="muted">Модов нет.</p>}
      <ul className="list">
        {mods?.map((m) => {
          const enabled = !/\.(disabled|timor-off)$/i.test(m.fileName);
          return (
            <li key={m.fileName}>
              <input
                type="checkbox"
                className="switch-input"
                role="switch"
                checked={enabled}
                disabled={running || busy}
                aria-label={`${enabled ? 'Выключить' : 'Включить'} ${m.fileName.replace(/\.(disabled|timor-off)$/i, '')}`}
                onChange={() =>
                  void run(async () => {
                    await window.timor.modrinth.toggleMod(inst.id, m.fileName);
                    await reload();
                  })
                }
              />
              <span className={`grow${enabled ? '' : ' muted'}`} title={m.fileName}>
                {m.fileName.replace(/\.(disabled|timor-off)$/i, '')}
                {m.legacyLan && <small className="muted"> · старый LAN-мод{enabled ? ' (может перекрывать меню Timor)' : ' (отключён)'}</small>}
              </span>
              <small className="muted">{formatBytes(m.size)}</small>
              <ModRemoveControl fileName={m.fileName} disabled={running || busy}
                onRemove={() => void run(async () => {
                  await window.timor.modrinth.removeMod(inst.id, m.fileName);
                  await reload();
                })}/>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function Worlds({ inst, running }: TabProps): JSX.Element {
  const L = useLauncher();
  const act = useAct();
  const [worlds, reload] = useList<WorldInfo>(() => window.timor.instance.worlds(inst.id));
  const [confirm, setConfirm] = useState<string | null>(null);

  return (
    <div className="stack">
      <div className="row">
        <OpenFolder id={inst.id} sub="saves" />
      </div>
      {worlds?.length === 0 && <p className="muted">Миров пока нет.</p>}
      <ul className="list">
        {worlds?.map((w) => (
          <li key={w.dirName}>
            <span className="grow">{w.dirName}</span>
            <small className="muted">{new Date(w.lastPlayed).toLocaleDateString('ru-RU')}</small>
            <button
              className="icon-btn"
              title="Сделать резервную копию"
              disabled={running}
              onClick={() =>
                void act(async () => {
                  await window.timor.instance.backupWorld(inst.id, w.dirName);
                  L.toast('success', 'Копия сохранена в timor-backups.');
                })
              }
            >
              <Archive size={15} />
            </button>
            {confirm === w.dirName ? (
              <button
                className="btn danger"
                disabled={running}
                onClick={() =>
                  void act(async () => {
                    await window.timor.instance.deleteWorld(inst.id, w.dirName);
                    await reload();
                  })
                }
              >
                В корзину
              </button>
            ) : (
              <button
                className="icon-btn danger"
                title="Удалить мир"
                disabled={running}
                onClick={() => setConfirm(w.dirName)}
              >
                <Trash2 size={15} />
              </button>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

function Servers({ inst, running }: TabProps): JSX.Element {
  const L = useLauncher();
  const act = useAct();
  const [servers, reload] = useList<ServerEntry>(() => window.timor.instance.servers(inst.id));
  const [name, setName] = useState('');
  const [address, setAddress] = useState('');

  return (
    <div className="stack">
      <form
        className="row"
        onSubmit={(e) => {
          e.preventDefault();
          void act(async () => {
            await window.timor.instance.addServer(inst.id, name, address);
            setName('');
            setAddress('');
            await reload();
          });
        }}
      >
        <input placeholder="Название" value={name} onChange={(e) => setName(e.target.value)} />
        <input
          className="grow"
          placeholder="Адрес"
          value={address}
          onChange={(e) => setAddress(e.target.value)}
        />
        <button className="btn primary" type="submit" disabled={running || !address.trim()}>
          Добавить
        </button>
      </form>
      {servers?.length === 0 && <p className="muted">Список серверов пуст.</p>}
      <ul className="list">
        {servers?.map((s, index) => (
          <li key={`${index}:${s.address}`}>
            <span className="grow">{s.name}</span>
            <small className="muted">{s.address}</small>
            <button
              className="icon-btn"
              title="Скопировать адрес"
              onClick={() =>
                void act(async () => {
                  await navigator.clipboard.writeText(s.address);
                  L.toast('info', 'Адрес скопирован.');
                })
              }
            >
              <Copy size={15} />
            </button>
            <button
              className="icon-btn danger"
              title="Убрать из списка"
              disabled={running}
              onClick={() =>
                void act(async () => {
                  await window.timor.instance.removeServer(inst.id, index);
                  await reload();
                })
              }
            >
              <Trash2 size={15} />
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Screenshots({ inst }: { inst: Instance }): JSX.Element {
  const act = useAct();
  const [shots] = useList<ScreenshotInfo>(() => window.timor.instance.screenshots(inst.id));
  return (
    <div className="stack">
      <div className="row">
        <OpenFolder id={inst.id} sub="screenshots" />
      </div>
      {shots?.length === 0 && <p className="muted">Скриншотов нет. В игре их делает клавиша F2.</p>}
      <div className="shots">
        {shots?.map((s) => (
          <button
            key={s.fileName}
            title={s.fileName}
            onClick={() =>
              void act(() => window.timor.instance.openScreenshot(inst.id, s.fileName))
            }
          >
            <img src={s.thumb} alt={s.fileName} />
          </button>
        ))}
      </div>
    </div>
  );
}

function Console({ inst }: { inst: Instance }): JSX.Element {
  const L = useLauncher();
  const act = useAct();
  const live = L.logs[inst.id];
  const [saved, setSaved] = useState('');
  const box = useRef<HTMLPreElement>(null);
  const text = live ? live.join('\n') : saved;

  useEffect(() => {
    void act(async () => setSaved(await window.timor.instance.latestLog(inst.id)));
  }, [inst.id, act]);

  useEffect(() => {
    if (box.current) box.current.scrollTop = box.current.scrollHeight;
  }, [text]);

  return (
    <div className="stack">
      <div className="row">
        <button
          className="btn"
          disabled={!text}
          onClick={() =>
            void act(async () => {
              await navigator.clipboard.writeText(text);
              L.toast('info', 'Лог скопирован.');
            })
          }
        >
          <Copy size={15} /> Скопировать
        </button>
        <OpenFolder id={inst.id} sub="logs" />
      </div>
      <pre className="logbox" ref={box}>
        {text || 'Лог появится после запуска игры.'}
      </pre>
    </div>
  );
}
