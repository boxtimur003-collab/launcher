import { Star } from 'lucide-react';
import { loaderIcon } from '../assets';
import { useLauncher } from '../store';
import { LOADER_LABEL } from '../../shared/types';

export function InstanceMenu({ close }: { close: () => void }): JSX.Element {
  const L = useLauncher();
  const pinned = new Set(L.settings?.pinnedInstanceIds ?? []);
  const ordered = [...L.instances].sort((a,b) => Number(pinned.has(b.id)) - Number(pinned.has(a.id)));
  return (
    <ul>
      {ordered.map((i) => (
        <li key={i.id}>
          <button
            className={i.id === L.selectedId ? 'active' : ''}
            onClick={() => {
              L.select(i.id);
              close();
            }}
          >
            <img src={i.icon ?? loaderIcon[i.loader]} alt="" width={22} height={22} />
            <span>
              {pinned.has(i.id) && <Star aria-label="Закреплено" size={12} fill="currentColor" />} {i.name}
              <small>
                {LOADER_LABEL[i.loader]} {i.mcVersion}
              </small>
            </span>
          </button>
        </li>
      ))}
      <li>
        <button
          onClick={() => {
            close();
            L.setModal('create');
          }}
        >
          + Новый инстанс
        </button>
      </li>
    </ul>
  );
}
