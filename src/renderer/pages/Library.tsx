import { useMemo, useState, type DragEvent } from 'react';
import {
  ArrowDownWideNarrow,
  ArrowUpNarrowWide,
  Boxes,
  ChevronDown,
  ChevronRight,
  FolderInput,
  FolderOpen,
  FolderPlus,
  GripVertical,
  Package,
  Pencil,
  Play,
  Plus,
  Search,
  Trash2,
  X,
  Settings2,
  Share2,
} from 'lucide-react';
import { InstanceArtwork } from '../components/InstanceArtwork';
import { BuildShareDialog } from '../components/BuildShareDialog';
import { useLauncher } from '../store';
import { Modal, timeAgo } from '../components/ui';
import { allGroupNames, buildSections, moveGroup, type Section } from '../lib/library';
import {
  LIB_SORT_LABEL,
  LOADER_LABEL,
  MAX_GROUP_NAME,
  type Instance,
  type LibSort,
} from '../../shared/types';

type GroupDialog = { mode: 'create' } | { mode: 'rename'; name: string } | null;

function GroupNameModal(props: {
  title: string;
  initial: string;
  onSubmit: (name: string) => void;
  onClose: () => void;
}): JSX.Element {
  const [value, setValue] = useState(props.initial);
  const submit = (): void => {
    if (value.trim()) props.onSubmit(value);
  };
  return (
    <Modal
      title={props.title}
      onClose={props.onClose}
      footer={
        <>
          <button className="btn" onClick={props.onClose}>
            Отмена
          </button>
          <button className="btn primary" disabled={!value.trim()} onClick={submit}>
            Сохранить
          </button>
        </>
      }
    >
      <label>
        Название группы
        <input
          autoFocus
          value={value}
          maxLength={MAX_GROUP_NAME}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') submit();
          }}
        />
      </label>
    </Modal>
  );
}

export function Library(): JSX.Element {
  const L = useLauncher();
  const s = L.settings;
  const [query, setQuery] = useState('');
  const [sharing, setSharing] = useState<Instance | null>(null);
  const [toDelete, setToDelete] = useState<Instance | null>(null);
  const [groupDialog, setGroupDialog] = useState<GroupDialog>(null);
  const [groupToRemove, setGroupToRemove] = useState<string | null>(null);
  const [moving, setMoving] = useState<Instance | null>(null);
  const [dragInst, setDragInst] = useState<string | null>(null);
  const [dragGroup, setDragGroup] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const [fileDrag, setFileDrag] = useState(false);

  const sort: LibSort = s?.libSort ?? 'lastPlayed';
  const dir = s?.libSortDir ?? 'desc';
  const groupOrder = useMemo(() => s?.groups ?? [], [s?.groups]);
  const collapsed = useMemo(() => new Set(s?.collapsedGroups ?? []), [s?.collapsedGroups]);
  const searching = query.trim() !== '';

  const sections = useMemo(
    () => buildSections(L.instances, groupOrder, query, sort, dir),
    [L.instances, groupOrder, query, sort, dir],
  );
  const names = useMemo(() => allGroupNames(L.instances, groupOrder), [L.instances, groupOrder]);
  const hasGroups = names.length > 0;

  const remove = async (): Promise<void> => {
    if (!toDelete) return;
    try {
      await window.timor.instances.remove(toDelete.id);
      L.toast('success', `Инстанс «${toDelete.name}» удалён.`);
      await L.refresh();
    } catch (e) {
      L.toast('error', (e as Error).message);
    } finally {
      setToDelete(null);
    }
  };

  const groupOp = async (fn: () => Promise<unknown>, okMsg?: string): Promise<void> => {
    try {
      await fn();
      await L.reloadSettings();
      if (okMsg) L.toast('success', okMsg);
    } catch (e) {
      L.toast('error', (e as Error).message);
    }
  };

  const moveInstance = (id: string, group: string | null): void => {
    const inst = L.instances.find((i) => i.id === id);
    if (!inst || (inst.group ?? null) === group) return;
    void groupOp(() => window.timor.instances.setGroup(id, group));
  };

  const toggleCollapsed = (name: string): void => {
    const next = new Set(collapsed);
    if (next.has(name)) next.delete(name);
    else next.add(name);
    void L.updateSettings({ collapsedGroups: [...next] });
  };

  const clearDrag = (): void => {
    setDragInst(null);
    setDragGroup(null);
    setOver(null);
  };

  const acceptsDrop = (name: string | null): boolean =>
    dragInst !== null || (dragGroup !== null && name !== null && name !== dragGroup);

  const onSectionOver = (e: DragEvent<HTMLElement>, name: string | null): void => {
    if (!acceptsDrop(name)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    setOver(name ?? '');
  };

  const onSectionDrop = (e: DragEvent<HTMLElement>, name: string | null): void => {
    if (!acceptsDrop(name)) return;
    e.preventDefault();
    e.stopPropagation();
    if (dragInst) {
      moveInstance(dragInst, name);
    } else if (dragGroup && name) {
      const next = moveGroup(names, dragGroup, name);
      void groupOp(() => window.timor.groups.reorder(next));
    }
    clearDrag();
  };

  const onFilesOver = (e: DragEvent<HTMLElement>): void => {
    if (!e.dataTransfer.types.includes('Files')) return;
    e.preventDefault();
    setFileDrag(true);
  };

  const onFilesDrop = (e: DragEvent<HTMLElement>): void => {
    if (!e.dataTransfer.types.includes('Files')) return;
    e.preventDefault();
    setFileDrag(false);
    const f = e.dataTransfer.files[0];
    if (!f) return;
    if (!/\.mrpack$/i.test(f.name)) {
      L.toast('error', 'Перетащите файл модпака Modrinth с расширением .mrpack.');
      return;
    }
    try {
      void L.openMrpack(window.timor.system.pathForFile(f));
    } catch (err) {
      L.toast('error', (err as Error).message);
    }
  };

  const renderCard = (i: Instance): JSX.Element => {
    const run = L.running.has(i.id);
    const installing = L.tasks.some((t) => t.key === `create:${i.id}` && t.status === 'running');
    const origin =
      {
        manual: '',
        prism: ' · из Prism',
        mrpack: ' · из .mrpack',
        external: ' · из другого лаунчера',
      }[i.source] ?? '';
    return (
      <article
        key={i.id}
        className={`card inst${i.id === L.selectedId ? ' selected' : ''}${dragInst === i.id ? ' dragging' : ''}`}
        draggable
        onDragStart={(e) => {
          e.dataTransfer.setData('text/plain', i.id);
          e.dataTransfer.effectAllowed = 'move';
          setDragInst(i.id);
        }}
        onDragEnd={clearDrag}
      >
        <header>
          <button type="button" className="inst-select" aria-pressed={i.id === L.selectedId} onClick={() => L.select(i.id)}>
            <InstanceArtwork instance={i} />
            <span className="inst-info">
              <strong className="inst-name">{i.name}</strong>
              <small>{LOADER_LABEL[i.loader]} {i.loaderVersion ?? ''} · Minecraft {i.mcVersion}</small>
              <small>{installing ? 'Идёт установка…' : i.installed ? `Играли: ${timeAgo(i.lastPlayed)}` : 'Требуется установка'}{origin}</small>
            </span>
          </button>
        </header>
        <footer>
          <button
            className="btn primary"
            disabled={installing}
            onClick={() => void (run ? L.stop(i.id) : L.play(i.id))}
          >
            <Play size={15} fill="currentColor" /> {run ? 'Остановить' : 'Играть'}
          </button>
          <div className="inst-tools" role="group" aria-label="Действия со сборкой">
            <button
              className="icon-btn"
              title="Переместить в группу"
              aria-label="Переместить в группу"
              onClick={() => setMoving(i)}
            >
              <FolderInput size={18} />
            </button>
            <button
              className="icon-btn"
              title="Открыть папку"
              aria-label="Открыть папку"
              onClick={() =>
                void window.timor.instances
                  .openFolder(i.id)
                  .catch((e: Error) => L.toast('error', e.message))
              }
            >
              <FolderOpen size={18} />
            </button>
            <button
              className="icon-btn"
              title="Настройки сборки"
              aria-label="Настройки сборки"
              onClick={() => L.openDetails(i.id)}
            >
              <Settings2 size={18} />
            </button>
            <button className="icon-btn" title="Моды (Modrinth)" aria-label="Моды (Modrinth)" onClick={() => L.openMods(i.id)}>
              <Boxes size={18} />
            </button>
            <button
              className="icon-btn danger"
              title="Удалить"
              aria-label="Удалить"
              disabled={run}
              onClick={() => setToDelete(i)}
            >
              <Trash2 size={18} />
            </button>
          </div>
        </footer>
        <button className="btn ghost inst-share-action" disabled={installing || run} onClick={() => setSharing(i)}><Share2 size={15} /> Поделиться сборкой</button>
      </article>
    );
  };

  const renderSection = (sec: Section): JSX.Element | null => {
    const isUngrouped = sec.name === null;
    if (isUngrouped && !hasGroups) {
      return sec.items.length > 0 ? (
        <div className="grid" key="flat">
          {sec.items.map(renderCard)}
        </div>
      ) : null;
    }
    if (isUngrouped && sec.items.length === 0 && dragInst === null) return null;

    const label = sec.name ?? 'Без группы';
    const isCollapsed = !searching && sec.name !== null && collapsed.has(sec.name);
    const overKey = sec.name ?? '';
    return (
      <section
        key={`g:${overKey}`}
        className={`group${over === overKey ? ' drop' : ''}${dragGroup === sec.name && sec.name ? ' dragging' : ''}`}
        onDragOver={(e) => onSectionOver(e, sec.name)}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(null);
        }}
        onDrop={(e) => onSectionDrop(e, sec.name)}
      >
        <header
          className="group-head"
          draggable={sec.name !== null}
          onDragStart={(e) => {
            if (sec.name === null) return;
            e.dataTransfer.setData('text/plain', sec.name);
            e.dataTransfer.effectAllowed = 'move';
            setDragGroup(sec.name);
          }}
          onDragEnd={clearDrag}
        >
          {sec.name !== null && <GripVertical size={16} className="grip" aria-hidden />}
          <button
            className="group-toggle"
            aria-expanded={!isCollapsed}
            disabled={searching}
            onClick={() => sec.name !== null && toggleCollapsed(sec.name)}
          >
            {isCollapsed ? <ChevronRight size={18} /> : <ChevronDown size={18} />}
            <h2>{label}</h2>
            <span className="badge">{sec.items.length}</span>
          </button>
          {sec.name !== null && (
            <>
              <button
                className="icon-btn"
                title="Переименовать группу"
                aria-label="Переименовать группу"
                onClick={() => setGroupDialog({ mode: 'rename', name: sec.name as string })}
              >
                <Pencil size={16} />
              </button>
              <button
                className="icon-btn danger"
                title="Удалить группу"
                aria-label="Удалить группу"
                onClick={() => setGroupToRemove(sec.name)}
              >
                <Trash2 size={16} />
              </button>
            </>
          )}
        </header>
        {!isCollapsed &&
          (sec.items.length > 0 ? (
            <div className="grid">{sec.items.map(renderCard)}</div>
          ) : (
            <p className="group-empty muted">
              Перетащите сюда инстанс или используйте «Переместить в группу».
            </p>
          ))}
      </section>
    );
  };

  return (
    <div
      className={`page library-page${fileDrag ? ' file-drag' : ''}`}
      onDragOver={onFilesOver}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setFileDrag(false);
      }}
      onDrop={onFilesDrop}
    >
      <div className="page-head">
        <h1>Библиотека</h1>
        <div className="row">
          <button className="btn" onClick={() => void L.openMrpack()}>
            <Package size={16} /> Импорт .mrpack
          </button>
          <button className="btn primary" onClick={() => L.setModal('create')}>
            <Plus size={16} /> Новый инстанс
          </button>
        </div>
      </div>

      {L.instances.length > 0 && (
        <div className="lib-toolbar">
          <div className="lib-search">
            <Search size={16} aria-hidden />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Поиск: название, версия, загрузчик, группа…"
              aria-label="Поиск по инстансам"
            />
            {query && (
              <button className="icon-btn" onClick={() => setQuery('')} aria-label="Очистить поиск">
                <X size={14} />
              </button>
            )}
          </div>
          <div className="lib-options" role="group" aria-label="Сортировка и группы">
            <select
              value={sort}
              aria-label="Сортировка"
              onChange={(e) => {
                const v = e.target.value as LibSort;
                void L.updateSettings({ libSort: v, libSortDir: v === 'name' ? 'asc' : 'desc' });
              }}
            >
              {(Object.keys(LIB_SORT_LABEL) as LibSort[]).map((k) => (
                <option key={k} value={k}>
                  {LIB_SORT_LABEL[k]}
                </option>
              ))}
            </select>
            <button
              className="icon-btn"
              title={dir === 'asc' ? 'По возрастанию' : 'По убыванию'}
              aria-label="Направление сортировки"
              onClick={() => void L.updateSettings({ libSortDir: dir === 'asc' ? 'desc' : 'asc' })}
            >
              {dir === 'asc' ? <ArrowUpNarrowWide size={18} /> : <ArrowDownWideNarrow size={18} />}
            </button>
            <button className="btn" onClick={() => setGroupDialog({ mode: 'create' })}>
              <FolderPlus size={16} /> Группа
            </button>
          </div>
        </div>
      )}

      {L.instances.length === 0 && (
        <div className="empty">
          <p>
            Здесь пока пусто. Создайте инстанс, импортируйте сборки из Prism или установите модпак
            .mrpack (можно перетащить файл в это окно).
          </p>
          <div className="row">
            <button className="btn primary" onClick={() => L.setModal('create')}>
              Создать инстанс
            </button>
            <button className="btn" onClick={() => L.setModal('prism')}>
              Импорт из Prism
            </button>
            <button className="btn" onClick={() => void L.openMrpack()}>
              Импорт .mrpack
            </button>
          </div>
        </div>
      )}

      {searching && sections.length === 0 && (
        <p className="empty">По запросу «{query.trim()}» ничего не найдено.</p>
      )}
      {sections.map(renderSection)}

      {fileDrag && (
        <div className="drop-overlay">Отпустите файл .mrpack, чтобы установить модпак</div>
      )}

      {groupDialog && (
        <GroupNameModal
          title={groupDialog.mode === 'create' ? 'Новая группа' : 'Переименовать группу'}
          initial={groupDialog.mode === 'rename' ? groupDialog.name : ''}
          onClose={() => setGroupDialog(null)}
          onSubmit={(name) => {
            const d = groupDialog;
            setGroupDialog(null);
            void groupOp(() =>
              d.mode === 'create'
                ? window.timor.groups.create(name)
                : window.timor.groups.rename(d.name, name),
            );
          }}
        />
      )}
      {groupToRemove && (
        <Modal
          title="Удалить группу?"
          onClose={() => setGroupToRemove(null)}
          footer={
            <>
              <button className="btn" onClick={() => setGroupToRemove(null)}>
                Отмена
              </button>
              <button
                className="btn danger"
                onClick={() => {
                  const g = groupToRemove;
                  setGroupToRemove(null);
                  void groupOp(() => window.timor.groups.remove(g), `Группа «${g}» удалена.`);
                }}
              >
                Удалить группу
              </button>
            </>
          }
        >
          <p>
            Группа «{groupToRemove}» будет удалена. Инстансы внутри неё останутся — они просто
            окажутся в разделе «Без группы».
          </p>
        </Modal>
      )}
      {sharing && <BuildShareDialog inst={sharing} close={() => setSharing(null)} />}
      {moving && (
        <Modal title={`Группа для «${moving.name}»`} onClose={() => setMoving(null)}>
          <ul className="javalist">
            {[null, ...names].map((g) => (
              <li key={g ?? ''}>
                <button
                  className={`btn${(moving.group ?? null) === g ? ' primary' : ''}`}
                  onClick={() => {
                    const id = moving.id;
                    setMoving(null);
                    moveInstance(id, g);
                  }}
                >
                  {g ?? 'Без группы'}
                </button>
              </li>
            ))}
          </ul>
          {names.length === 0 && (
            <p className="muted small">Групп пока нет — создайте первую кнопкой «Группа».</p>
          )}
        </Modal>
      )}
      {toDelete && (
        <Modal
          title="Удалить инстанс?"
          onClose={() => setToDelete(null)}
          footer={
            <>
              <button className="btn" onClick={() => setToDelete(null)}>
                Отмена
              </button>
              <button className="btn danger" onClick={() => void remove()}>
                Удалить навсегда
              </button>
            </>
          }
        >
          <p>
            Папка «{toDelete.name}» будет удалена вместе с модами, настройками и мирами. Это
            действие нельзя отменить.
          </p>
        </Modal>
      )}
    </div>
  );
}
