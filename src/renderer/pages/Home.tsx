import { useState } from 'react';
import { ArrowRight, ChevronDown, Download, Plus, Boxes, Share2, Users } from 'lucide-react';
import { BuildShareDialog } from '../components/BuildShareDialog';
import type { Instance } from '../../shared/types';
import { Dropdown } from '../components/Dropdown';
import { InstanceMenu } from '../components/InstanceMenu';
import { PlayButton } from '../components/PlayButton';
import { assets } from '../assets';
import { InstanceArtwork } from '../components/InstanceArtwork';
import { useLauncher } from '../store';
import { timeAgo } from '../components/ui';
import { LOADER_LABEL } from '../../shared/types';
import { MODRINTH_URL, NEWS_URL } from '../../shared/config';

export function Home(): JSX.Element {
  const L = useLauncher();
  const sel = L.selected;
  const [sharing, setSharing] = useState<Instance | null>(null);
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
        <img className="hero-art" src={assets.launcherLandscape} alt="" draggable={false} fetchPriority="high" />
        <div className="hero-text">
          <h1>Добро пожаловать в Тимор лаунчер!</h1>
          <p>
            {sel
              ? `Выбрано: ${sel.name} — ${LOADER_LABEL[sel.loader]} ${sel.mcVersion}`
              : 'Ваше приключение в Minecraft начинается здесь.'}
          </p>
          <div className="play-row">
            <PlayButton className="btn play" />
            <Dropdown
              className="btn play-more"
              label="Выбрать инстанс"
              trigger={<ChevronDown size={20} />}
            >
              {(close) => <InstanceMenu close={close} />}
            </Dropdown>
          </div>
        </div>
      </section>

      {sharing && <BuildShareDialog inst={sharing} close={() => setSharing(null)} />}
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
            <b>Тимор лаунчер 1.0.0</b>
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
        <div className="home-builds">
          {L.instances.slice(0, 3).map((i) => (
            <button
              key={i.id}
              className={`home-build${i.id === L.selectedId ? ' selected' : ''}`}
              aria-pressed={i.id === L.selectedId}
              onClick={() => L.select(i.id)}
              onDoubleClick={() => void L.play(i.id)}
              title={`${i.name} · ${LOADER_LABEL[i.loader]} ${i.mcVersion} — двойной щелчок для запуска`}
            >
              <InstanceArtwork instance={i} />
              <span className="home-build-info">
                <b>{i.name}</b>
                <small>
                  {LOADER_LABEL[i.loader]} {i.mcVersion} · {timeAgo(i.lastPlayed)}
                </small>
              </span>
            </button>
          ))}
          <button className="home-build home-build-create" onClick={() => L.setModal('create')}>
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
          {sel && <button onClick={() => setSharing(sel)}><span className="qi"><Share2 size={26} color="var(--accent)" /></span>Поделиться сборкой</button>}
          <button onClick={() => L.setPage('friends')}><span className="qi"><Users size={26} color="var(--accent)" /></span>Играть с другом</button>
          <button onClick={() => L.setModal('prism')}>
            <span className="qi">
              <img src={assets.iconImport} alt="" width={34} height={34} />
              {L.prism && <i className="pulse" title="Prism найден" />}
            </span>
            Импорт из Prism
          </button>
          <button onClick={() => L.setModal('launchers')}>
            <span className="qi">
              <Download size={30} color="var(--accent)" />
            </span>
            Другие лаунчеры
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
