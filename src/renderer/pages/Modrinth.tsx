import { useCallback, useEffect, useState } from 'react';
import { Check, Download, Loader2, RefreshCw, Search, Trash2 } from 'lucide-react';
import { assets } from '../assets';
import { useLauncher } from '../store';
import { formatBytes } from '../components/ui';
import { LOADER_LABEL, type ContentKind, type ModFile, type ModrinthHit } from '../../shared/types';

const KINDS: [ContentKind, string][] = [
  ['mod', 'Моды'],
  ['modpack', 'Модпаки'],
  ['resourcepack', 'Ресурспаки'],
  ['shader', 'Шейдеры'],
];

export function Modrinth(): JSX.Element {
  const L = useLauncher();
  const [target, setTarget] = useState<string>(L.modrinthTarget ?? L.selectedId ?? '');
  const [query, setQuery] = useState('');
  const [hits, setHits] = useState<ModrinthHit[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [installing, setInstalling] = useState<string | null>(null);
  const [mods, setMods] = useState<ModFile[]>([]);
  /** Проекты Modrinth, которые уже скачаны в выбранный инстанс: у них на карточке видна отметка. */
  const [have, setHave] = useState<Set<string>>(new Set());

  const [kind, setKind] = useState<ContentKind>('mod');

  const inst = L.instances.find((i) => i.id === target) ?? null;

  const loadMods = useCallback(async () => {
    if (!inst) {
      setMods([]);
      setHave(new Set());
      return;
    }
    try {
      setMods(await window.timor.modrinth.listMods(inst.id));
    } catch {
      setMods([]);
    }
    try {
      if (kind === 'modpack') {
        // модпак ставится отдельным инстансом: отмечаем те, из которых уже сделан инстанс
        setHave(new Set(L.instances.map((i) => i.packProject).filter((x): x is string => !!x)));
      } else {
        setHave(new Set(await window.timor.modrinth.installedIds(inst.id, kind)));
      }
    } catch {
      setHave(new Set());
    }
  }, [inst, kind, L.instances]);

  const search = useCallback(
    async (offset: number, append: boolean) => {
      // модпаки можно искать и без инстанса
      if (!inst && kind !== 'modpack') return;
      setLoading(true);
      setError('');
      try {
        const r = await window.timor.modrinth.search({
          query,
          mcVersion: inst?.mcVersion ?? '',
          loader: inst?.loader ?? 'vanilla',
          offset,
          kind,
        });
        setHits((h) => (append ? [...h, ...r.hits] : r.hits));
        setTotal(r.total);
      } catch (e) {
        setHits([]);
        setError((e as Error).message);
      } finally {
        setLoading(false);
      }
    },
    [inst, query, kind],
  );

  useEffect(() => {
    void search(0, false);
    void loadMods();
    // поиск запускается при смене инстанса; по запросу — кнопкой/Enter
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inst?.id, kind]);

  const install = async (h: ModrinthHit): Promise<void> => {
    if (!inst && kind !== 'modpack') return;
    setInstalling(h.project_id);
    try {
      if (kind === 'modpack') {
        const created = await window.timor.modrinth.installModpack(h.project_id);
        await L.refresh();
        setHave((x) => new Set(x).add(h.project_id));
        L.toast('success', `Модпак «${created.name}» установлен.`);
        return;
      }
      if (!inst) return;
      const r = await window.timor.modrinth.install(inst.id, h.project_id, kind);
      L.toast(
        'success',
        `Установлено файлов: ${r.installed.length}${r.skipped.length ? `, пропущено зависимостей: ${r.skipped.length}` : ''}`,
      );
      setHave((x) => new Set(x).add(h.project_id));
      await loadMods();
    } catch (e) {
      L.toast('error', (e as Error).message);
    } finally {
      setInstalling(null);
    }
  };

  return (
    <div className="page">
      <div className="page-head">
        <h1>
          <img src={assets.iconModrinth} alt="" width={30} height={30} /> Modrinth
        </h1>
        <select
          value={target}
          onChange={(e) => setTarget(e.target.value)}
          aria-label="Инстанс для установки"
        >
          {L.instances.length === 0 && <option value="">Нет инстансов</option>}
          {L.instances.map((i) => (
            <option key={i.id} value={i.id}>
              {i.name} — {LOADER_LABEL[i.loader]} {i.mcVersion}
            </option>
          ))}
        </select>
      </div>

      <div className="tabs" role="tablist">
        {KINDS.map(([id, label]) => (
          <button
            key={id}
            role="tab"
            aria-selected={kind === id}
            className={`tab${kind === id ? ' active' : ''}`}
            onClick={() => {
              setHits([]);
              setTotal(0);
              setError('');
              setKind(id);
            }}
          >
            {label}
          </button>
        ))}
      </div>

      {!inst && kind !== 'modpack' && <p className="empty">Сначала создайте инстанс.</p>}
      {inst && kind === 'mod' && inst.loader === 'vanilla' && (
        <p className="empty">
          Инстанс «{inst.name}» — Vanilla, моды в него не ставятся. Создайте инстанс с Fabric,
          Forge, Quilt или NeoForge.
        </p>
      )}

      {(kind === 'modpack' || (inst && !(kind === 'mod' && inst.loader === 'vanilla'))) && (
        <div className={kind === 'mod' ? 'mr-layout' : ''}>
          <section>
            <form
              className="searchbar"
              onSubmit={(e) => {
                e.preventDefault();
                void search(0, false);
              }}
            >
              <Search size={18} />
              <input
                placeholder={
                  kind === 'modpack'
                    ? 'Поиск модпаков'
                    : `Поиск для ${LOADER_LABEL[inst?.loader ?? 'vanilla']} ${inst?.mcVersion ?? ''}`
                }
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
              <button className="btn primary" type="submit" disabled={loading}>
                Найти
              </button>
            </form>
            {error && <p className="error-text">{error}</p>}
            <ul className="hits">
              {hits.map((h) => (
                <li key={h.project_id} className={`card${have.has(h.project_id) ? " is-installed" : ""}`}>
                  {h.icon_url ? (
                    <img src={h.icon_url} alt="" width={52} height={52} />
                  ) : (
                    <div className="noicon" />
                  )}
                  <div className="hit-text">
                    <b>
                      {h.title}
                      {have.has(h.project_id) && (
                        <span className="badge-installed" title="Уже скачано в этот инстанс">
                          <Check size={12} /> Установлено
                        </span>
                      )}
                    </b>
                    <span>{h.description}</span>
                    <small>
                      {h.author} · {h.downloads.toLocaleString('ru-RU')} загрузок
                    </small>
                  </div>
                  <button
                    className={`btn${have.has(h.project_id) ? '' : ' primary'}`}
                    disabled={installing !== null}
                    onClick={() => void install(h)}
                  >
                    {installing === h.project_id ? (
                      <Loader2 size={16} className="spin" />
                    ) : have.has(h.project_id) ? (
                      <RefreshCw size={16} />
                    ) : (
                      <Download size={16} />
                    )}
                    {have.has(h.project_id) ? 'Переустановить' : 'Установить'}
                  </button>
                </li>
              ))}
            </ul>
            {loading && <p className="muted">Загрузка…</p>}
            {!loading && hits.length === 0 && !error && <p className="muted">Ничего не найдено.</p>}
            {hits.length < total && !loading && (
              <button className="btn" onClick={() => void search(hits.length, true)}>
                Показать ещё
              </button>
            )}
          </section>
          {kind === 'mod' && inst && (
            <aside className="card installed">
              <h2>Установлено ({mods.length})</h2>
              {mods.length === 0 && <p className="muted">Папка mods пуста.</p>}
              <ul>
                {mods.map((m) => (
                  <li key={m.fileName}>
                    <span title={m.fileName}>{m.fileName}</span>
                    <small>{formatBytes(m.size)}</small>
                    <button
                      className="icon-btn danger"
                      title="Удалить мод"
                      onClick={() =>
                        void window.timor.modrinth
                          .removeMod(inst.id, m.fileName)
                          .then(loadMods)
                          .catch((e: Error) => L.toast('error', e.message))
                      }
                    >
                      <Trash2 size={15} />
                    </button>
                  </li>
                ))}
              </ul>
            </aside>
          )}
        </div>
      )}
    </div>
  );
}
