import { useState } from 'react';
import { ArrowRight, ChevronDown, Loader2, Play, Plus, Boxes } from 'lucide-react';
import { assets, loaderIcon } from '../assets';
import { useLauncher } from '../store';
import { timeAgo } from '../components/ui';
import { LOADER_LABEL } from '../../shared/types';
import { MODRINTH_URL, NEWS_URL } from '../../shared/config';

export function Home(): JSX.Element {
  const L = useLauncher();
  const [menu, setMenu] = useState(false);
  const sel = L.selected;
  const isRunning = sel ? L.running.has(sel.id) : false;
  const launching = sel
    ? L.tasks.some((t) => t.key === `launch:${sel.id}` && t.status === 'running')
    : false;
  const showBanner = L.prism && L.prism.instances.length > 0 && !L.settings?.prismBannerDismissed;

  return (
    <div className="home">
      {showBanner && L.prism && (
        <div className="banner">
          <img src={assets.iconImport} alt="" width={40} height={40} />
          <div>
            <b>Найдены инстансы Prism: {L.prism.instances.length}</b>
            <span>Перенесите сборки, моды и миры одним нажатием.</span>
          </div>
          <button className="btn primary" onClick={() => L.setModal('prism')}>
            Импортировать все
          </button>
          <button
            className="btn ghost"
            onClick={() => void L.updateSettings({ prismBannerDismissed: true })}
          >
            Скрыть
          </button>
        </div>
      )}

      <section className="hero">
        <div className="hero-text">
          <h1>Добро пожаловать в TimorLauncher!</h1>
          <p>
            {sel
              ? `Выбрано: ${sel.name} — ${LOADER_LABEL[sel.loader]} ${sel.mcVersion}`
              : 'Ваше приключение в Minecraft начинается здесь.'}
          </p>
          <div className="play-row">
            <button
              className="btn play"
              disabled={isRunning || launching}
              onClick={() => void L.play()}
            >
              {launching ? (
                <Loader2 size={20} className="spin" />
              ) : (
                <Play size={20} fill="currentColor" />
              )}
              {isRunning
                ? 'Игра запущена'
                : launching
                  ? 'Запуск…'
                  : sel
                    ? 'Играть'
                    : 'Создать и играть'}
            </button>
            <div className="menu-wrap">
              <button
                className="btn play-more"
                onClick={() => setMenu((m) => !m)}
                aria-label="Выбрать инстанс"
                aria-expanded={menu}
              >
                <ChevronDown size={20} />
              </button>
              {menu && (
                <ul className="menu" onMouseLeave={() => setMenu(false)}>
                  {L.instances.slice(0, 8).map((i) => (
                    <li key={i.id}>
                      <button
                        onClick={() => {
                          L.select(i.id);
                          setMenu(false);
                        }}
                      >
                        {i.name}
                      </button>
                    </li>
                  ))}
                  <li>
                    <button
                      onClick={() => {
                        setMenu(false);
                        L.setModal('create');
                      }}
                    >
                      + Новый инстанс
                    </button>
                  </li>
                </ul>
              )}
            </div>
          </div>
        </div>
      </section>

      <section className="card news">
        <div className="card-head">
          <h2>Новости</h2>
          <button className="link" onClick={() => void window.timor.system.openExternal(NEWS_URL)}>
            Все <ArrowRight size={14} />
          </button>
        </div>
        <article>
          <img src={assets.news1} alt="" />
          <div>
            <b>TimorLauncher 1.0.0</b>
            <span>Новая эра лаунчера.</span>
            <small>Первый релиз</small>
          </div>
        </article>
        <article>
          <img src={assets.news2} alt="" />
          <div>
            <b>Импорт из Prism</b>
            <span>Переносите инстансы одной кнопкой.</span>
            <small>Новое</small>
          </div>
        </article>
      </section>

      <section className="card instances">
        <div className="card-head">
          <h2>Мои инстансы</h2>
          <button className="link" onClick={() => L.setPage('library')}>
            Все <ArrowRight size={14} />
          </button>
        </div>
        <div className="tiles">
          {L.instances.slice(0, 3).map((i) => (
            <button
              key={i.id}
              className={`tile${i.id === L.selectedId ? ' selected' : ''}`}
              onClick={() => L.select(i.id)}
              onDoubleClick={() => void L.play(i.id)}
              title="Двойной щелчок — запустить"
            >
              <img src={loaderIcon[i.loader]} alt="" width={44} height={44} />
              <span>
                <b>{i.name}</b>
                <small>
                  {LOADER_LABEL[i.loader]} {i.mcVersion} · {timeAgo(i.lastPlayed)}
                </small>
              </span>
            </button>
          ))}
          <button className="tile create" onClick={() => L.setModal('create')}>
            <Plus size={22} />
            <span>Создать инстанс</span>
          </button>
        </div>
      </section>

      <section className="card quick">
        <div className="card-head">
          <h2>Быстрые действия</h2>
        </div>
        <div className="quick-grid">
          <button onClick={() => L.setModal('prism')}>
            <span className="qi">
              <img src={assets.iconImport} alt="" width={34} height={34} />
              {L.prism && <i className="pulse" title="Prism найден" />}
            </span>
            Импорт из Prism
          </button>
          <button onClick={() => L.setPage('settings')}>
            <span className="qi">
              <img src={assets.iconSettings} alt="" width={34} height={34} />
            </span>
            Настройки
          </button>
          <button onClick={() => (sel ? L.openMods(sel.id) : L.setPage('modrinth'))}>
            <span className="qi">
              <Boxes size={30} color="var(--accent)" />
            </span>
            Моды
          </button>
          <button onClick={() => void window.timor.system.openExternal(MODRINTH_URL)}>
            <span className="qi">
              <img src={assets.iconModrinth} alt="" width={34} height={34} />
            </span>
            Modrinth
          </button>
        </div>
      </section>
    </div>
  );
}
