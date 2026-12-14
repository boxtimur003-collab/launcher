import { useState } from 'react';
import { ChevronDown, Trash2, User } from 'lucide-react';
import { Dropdown } from './Dropdown';
import { useLauncher } from '../store';

export function NickMenu(): JSX.Element | null {
  const L = useLauncher();
  const [name, setName] = useState('');
  const s = L.settings;
  if (!s) return null;

  const add = async (): Promise<boolean> => {
    const nick = name.trim();
    const ok = await L.updateSettings({
      nickname: nick,
      nicknames: [...s.nicknames.filter((n) => n !== nick), nick],
    });
    if (ok) setName('');
    return ok;
  };

  return (
    <Dropdown
      className="nick-button no-drag"
      label="Выбор ника"
      trigger={
        <>
          <User size={16} />
          <span>{s.nickname}</span>
          <ChevronDown size={14} />
        </>
      }
    >
      {(close) => (
        <>
          <ul>
            {s.nicknames.map((n) => (
              <li key={n} className="nick-row">
                <button
                  className={n === s.nickname ? 'active' : ''}
                  onClick={() => {
                    void L.updateSettings({ nickname: n });
                    close();
                  }}
                >
                  {n}
                </button>
                {n !== s.nickname && (
                  <button
                    className="icon-btn danger"
                    title="Удалить ник"
                    onClick={() =>
                      void L.updateSettings({ nicknames: s.nicknames.filter((x) => x !== n) })
                    }
                  >
                    <Trash2 size={14} />
                  </button>
                )}
              </li>
            ))}
          </ul>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void add().then((ok) => ok && close());
            }}
          >
            <input
              placeholder="Новый ник"
              maxLength={16}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
            <button className="btn primary" type="submit" disabled={!name.trim()}>
              Добавить
            </button>
          </form>
          <p className="muted small">Прогресс на серверах и в мирах привязан к нику.</p>
        </>
      )}
    </Dropdown>
  );
}
