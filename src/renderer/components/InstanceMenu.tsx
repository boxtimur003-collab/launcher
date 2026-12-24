import { Star, Check, Plus } from 'lucide-react';
import { InstanceIcon } from './InstanceArtwork';
import { useLauncher } from '../store';
import { LOADER_LABEL } from '../../shared/types';

export function InstanceMenu({ close }: { close: () => void }): JSX.Element {
  const L = useLauncher();
  const pinned = new Set(L.settings?.pinnedInstanceIds ?? []);
  const ordered = [...L.instances].sort(
    (a, b) => Number(pinned.has(b.id)) - Number(pinned.has(a.id)),
  );
  return (
    <ul className="build-menu" aria-label="Сборки">
      <li className="build-menu-heading" aria-hidden="true">
        <span>Ваши сборки</span>
        <span>{ordered.length}</span>
      </li>
      {!ordered.length && <li className="build-empty">Нет сборок. Создайте первую.</li>}
      {ordered.map((i) => (
        <li key={i.id}>
          <button
            className={i.id === L.selectedId ? 'active' : ''}
            aria-pressed={i.id === L.selectedId}
            onClick={() => {
              L.select(i.id);
              close();
            }}
          >
            <InstanceIcon instance={i} size={32} />
            <span>
              <span className="build-name">
                {pinned.has(i.id) && <Star aria-label="Закреплено" size={12} fill="currentColor" />}
                <b title={i.name}>{i.name}</b>
              </span>
              <small>
                {LOADER_LABEL[i.loader]} {i.mcVersion}
              </small>
            </span>
            {i.id === L.selectedId && (
              <Check className="build-check" size={17} aria-label="Выбрано" />
            )}
          </button>
        </li>
      ))}
      <li className="build-new">
        <button
          onClick={() => {
            close();
            L.setModal('create');
          }}
        >
          <Plus size={16} /> Новая сборка
        </button>
      </li>
    </ul>
  );
}
