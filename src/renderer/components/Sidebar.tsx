import { ChevronDown, House, Info, LayoutGrid, Settings as Cog } from 'lucide-react';
import { assets, loaderIcon } from '../assets';
import { useLauncher, type Page } from '../store';
import { LOADER_LABEL } from '../../shared/types';

export function Sidebar(): JSX.Element {
  const L = useLauncher();
  const nav: { id: Page; label: string; icon: JSX.Element }[] = [
    { id: 'home', label: 'Главная', icon: <House size={22} /> },
    { id: 'library', label: 'Библиотека', icon: <LayoutGrid size={22} /> },
    {
      id: 'modrinth',
      label: 'Modrinth',
      icon: <img src={assets.iconModrinth} alt="" width={22} height={22} />,
    },
    { id: 'settings', label: 'Настройки', icon: <Cog size={22} /> },
    { id: 'about', label: 'О лаунчере', icon: <Info size={22} /> },
  ];
  return (
    <aside className="sidebar">
      <nav aria-label="Разделы">
        {nav.map((n) => (
          <button
            key={n.id}
            className={`nav-item${L.page === n.id ? ' active' : ''}`}
            onClick={() => L.setPage(n.id)}
            aria-current={L.page === n.id ? 'page' : undefined}
          >
            {n.icon}
            <span>{n.label}</span>
          </button>
        ))}
      </nav>
      <div className="sidebar-foot">
        <label className="instance-picker">
          <img
            src={
              L.selected ? (L.selected.icon ?? loaderIcon[L.selected.loader]) : loaderIcon.vanilla
            }
            alt=""
            width={32}
            height={32}
          />
          <span className="ip-text">
            {L.instances.length === 0 ? (
              <em>Нет инстансов</em>
            ) : (
              <>
                <b>{L.selected?.name ?? '—'}</b>
                <small>
                  {L.selected ? `${LOADER_LABEL[L.selected.loader]} ${L.selected.mcVersion}` : ''}
                </small>
              </>
            )}
          </span>
          <ChevronDown size={18} />
          <select
            value={L.selectedId ?? ''}
            onChange={(e) => L.select(e.target.value)}
            disabled={L.instances.length === 0}
            aria-label="Выбранный инстанс"
          >
            {L.instances.map((i) => (
              <option key={i.id} value={i.id}>
                {i.name}
              </option>
            ))}
          </select>
        </label>
        <div className="online">
          <span className={`dot${L.online ? ' on' : ''}`} />
          {L.online ? 'В сети' : 'Нет сети'}
        </div>
      </div>
    </aside>
  );
}
