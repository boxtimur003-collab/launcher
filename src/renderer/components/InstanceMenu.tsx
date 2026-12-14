import { loaderIcon } from '../assets';
import { useLauncher } from '../store';
import { LOADER_LABEL } from '../../shared/types';

export function InstanceMenu({ close }: { close: () => void }): JSX.Element {
  const L = useLauncher();
  return (
    <ul>
      {L.instances.map((i) => (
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
              {i.name}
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
