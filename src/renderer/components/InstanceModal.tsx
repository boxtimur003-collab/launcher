import { useCallback, useEffect, useRef, useState } from 'react';
import { Archive, ArrowUpCircle, Copy, FolderOpen, Star, Trash2 } from 'lucide-react';
import { Modal, formatBytes } from './ui';
import { BuildShareDialog } from './BuildShareDialog';
import { useLauncher } from '../store';
import { InstanceIcon } from './InstanceArtwork';
import { BuildArtworkPicker } from './BuildArtworkPicker';
import type { BuildArtworkId } from '../../shared/buildArtwork';
import { PartChecks, SourceSelect } from './TransferPicker';
import { DEFAULT_PARTS } from '../../shared/types';
import {
  LOADERS,
  LOADER_LABEL,
  type Instance,
  type Loader,
  type McVersionInfo,
  type ModFile,
  type ModUpdate,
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
      <div className="tabs" role="tablist">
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
      <div className="tab-panel">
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
  const [loaderVersion, setLoaderVersion] = useState(inst.loaderVersion ?? '');
  const [ram, setRam] = useState(inst.ramMb ? String(inst.ramMb) : '');
  const [jvm, setJvm] = useState(inst.jvmArgs ?? '');
  const [versions, setVersions] = useState<McVersionInfo[]>([]);
  const [loaderVersions, setLoaderVersions] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [showArtwork, setShowArtwork] = useState(false);
  const [artBusy, setArtBusy] = useState(false);

  useEffect(() => {
    void act(async () => setVersions(await window.timor.versions.minecraft()));
  }, [act]);

  useEffect(() => {
    let stale = false;
    setLoaderVersions([]);
    if (loader === 'vanilla') return;
    void act(async () => {
      const list = await window.timor.versions.loader(loader, mc);
      if (stale) return;
      setLoaderVersions(list);
      setLoaderVersion((cur) => {
        const keep = list.includes(cur) || (loader === inst.loader && mc === inst.mcVersion && cur);
        return keep ? cur : (list[0] ?? '');
      });
    });
    return () => {
      stale = true;
    };
  }, [loader, mc, act, inst.loader, inst.mcVersion]);

  const versionChanged =
    mc !== inst.mcVersion ||
    loader !== inst.loader ||
    (loader !== 'vanilla' && loaderVersion !== (inst.loaderVersion ?? ''));

  const save = (): Promise<void> =>
    act(async () => {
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
    });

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
    <div className="stack">
      <div className="row build-appearance-row">
        <InstanceIcon instance={inst} size={56} />
        <button className="btn" type="button" aria-expanded={showArtwork} onClick={() => setShowArtwork(v => !v)}>
          {showArtwork ? 'Скрыть рисунки' : 'Сменить оформление'}
        </button>
        <span className="muted small">Наиграно: {hours} ч.</span>
      </div>
      {showArtwork && <section className="build-appearance-panel" aria-label="Оформление сборки">
          <h3>Готовые рисунки</h3>
          <p className="muted small">Рисунок станет обложкой и значком этой сборки. Своя иконка не удаляется.</p>
          <BuildArtworkPicker value={inst.artwork ?? null} disabled={artBusy} onChange={(artwork: BuildArtworkId | null) => {
            if ((inst.artwork ?? null) === artwork) return;
            setArtBusy(true);
            void act(async () => { await window.timor.instance.setArtwork(inst.id, artwork); await L.refresh(); }).finally(() => setArtBusy(false));
          }}/>
          <div className="row build-appearance-actions">
            <button type="button" className="btn" disabled={artBusy} onClick={() => {
              setArtBusy(true); void act(async () => { await window.timor.instance.pickIcon(inst.id); await L.refresh(); }).finally(() => setArtBusy(false));
            }}>Загрузить свою иконку</button>
            {inst.icon && inst.artwork && <button type="button" className="btn" disabled={artBusy} onClick={() => {
              setArtBusy(true); void act(async () => { await window.timor.instance.setArtwork(inst.id, null); await L.refresh(); }).finally(() => setArtBusy(false));
            }}>Вернуть свою иконку</button>}
            {inst.icon && !inst.artwork && <button type="button" className="btn" disabled={artBusy} onClick={() => {
              setArtBusy(true); void act(async () => { await window.timor.instance.resetIcon(inst.id); await L.refresh(); }).finally(() => setArtBusy(false));
            }}>Убрать свою иконку</button>}
          </div>
        </section>}
      <label className="field">
        Название
        <input value={name} onChange={(e) => setName(e.target.value)} />
      </label>
      <div className="row">
        <label className="field">
          Minecraft
          <select value={mc} onChange={(e) => setMc(e.target.value)}>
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
          <select value={loader} onChange={(e) => setLoader(e.target.value as Loader)}>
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
            <select value={loaderVersion} onChange={(e) => setLoaderVersion(e.target.value)}>
              {!loaderVersions.includes(loaderVersion) && (
                <option value={loaderVersion}>{loaderVersion || '—'}</option>
              )}
              {loaderVersions.map((v) => (
                <option key={v} value={v}>
                  {v}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      {versionChanged && (
        <p className="muted small">
          Новая версия скачается при запуске. Перед сменой будут сделаны копии миров.
        </p>
      )}
      <div className="row">
        <label className="field">
          Память, МБ (пусто — из общих настроек)
          <input
            type="number"
            min={512}
            step={512}
            value={ram}
            onChange={(e) => setRam(e.target.value)}
          />
        </label>
        <label className="field grow">
          Аргументы Java
          <input value={jvm} onChange={(e) => setJvm(e.target.value)} />
        </label>
      </div>
      <div className="row">
        <button className="btn primary" disabled={running} onClick={() => void save()}>
          Сохранить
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

      <TransferBlock inst={inst} running={running} />

      <h3>Поделиться с другом</h3>
      <p className="muted small">Сохранить файл сборки или отправить карточку с точным составом в чат.</p>
      <button className="btn" disabled={running || busy} onClick={() => setSharing(true)}>Поделиться сборкой</button>
      {sharing && <BuildShareDialog inst={inst} close={() => setSharing(false)} />}
      <button className="btn" aria-pressed={L.settings?.pinnedInstanceIds?.includes(inst.id) ?? false}
        onClick={() => {
          const pinned = new Set(L.settings?.pinnedInstanceIds ?? []);
          if (pinned.has(inst.id)) pinned.delete(inst.id); else pinned.add(inst.id);
          void L.updateSettings({ pinnedInstanceIds: [...pinned] });
        }}><Star size={15} />{L.settings?.pinnedInstanceIds?.includes(inst.id) ? 'Убрать из быстрого доступа' : 'Закрепить для быстрого запуска'}</button>

      <h3>Перенос из прежнего лаунчера</h3>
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
      <h3>Перенести управление</h3>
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
  const [updates, setUpdates] = useState<ModUpdate[] | null>(null);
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
          Добавить моды
        </button>
        <button
          className="btn"
          disabled={busy}
          onClick={() =>
            void run(async () => setUpdates(await window.timor.modrinth.checkUpdates(inst.id)))
          }
        >
          {busy ? 'Подождите…' : 'Проверить обновления'}
        </button>
        {updates && updates.length > 0 && (
          <button
            className="btn"
            disabled={busy || running}
            onClick={() =>
              void run(async () => {
                await window.timor.modrinth.updateAll(inst.id);
                setUpdates(null);
                await reload();
              })
            }
          >
            <ArrowUpCircle size={15} /> Обновить все ({updates.length})
          </button>
        )}
        <OpenFolder id={inst.id} sub="mods" />
      </div>
      {updates?.length === 0 && <p className="muted">Обновлений на Modrinth не найдено.</p>}
      {mods?.length === 0 && <p className="muted">Модов нет.</p>}
      <ul className="list">
        {mods?.map((m) => {
          const enabled = !m.fileName.endsWith('.disabled');
          const update = updates?.find((u) => u.fileName === m.fileName);
          return (
            <li key={m.fileName}>
              <input
                type="checkbox"
                className="instance-mod-toggle"
                checked={enabled}
                disabled={running || busy}
                aria-label={`${enabled ? 'Выключить' : 'Включить'} ${m.fileName.replace(/\.disabled$/, '')}`}
                onChange={() =>
                  void run(async () => {
                    await window.timor.modrinth.toggleMod(inst.id, m.fileName);
                    setUpdates(null);
                    await reload();
                  })
                }
              />
              <span className={`grow${enabled ? '' : ' muted'}`} title={m.fileName}>
                {m.fileName.replace(/\.disabled$/, '')}
                {update && <span className="badge">есть {update.version}</span>}
              </span>
              <small className="muted">{formatBytes(m.size)}</small>
              <button
                className="icon-btn danger"
                title="Удалить мод"
                disabled={running}
                onClick={() =>
                  void act(async () => {
                    await window.timor.modrinth.removeMod(inst.id, m.fileName);
                    await reload();
                  })
                }
              >
                <Trash2 size={15} />
              </button>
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
