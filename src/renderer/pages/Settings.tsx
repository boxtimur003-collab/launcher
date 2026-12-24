import { holidayGarlandEnabled, setHolidayGarlandEnabled } from '../../../web/assets/holiday-garland.mjs';
import { GatePin } from '../social/Gate';
import { AccountManager } from '../components/AccountManager';
import { autoMedia, clearChatCache } from '../components/media';
import { ConnectionSection } from '../components/ConnectionSection';
import { Fold } from '../components/Fold';
import { SettingsArtwork, type SettingsArtName } from '../components/SettingsArtwork';
import { PartChecks, SourceSelect } from '../components/TransferPicker';
import { useTurn } from '../social/TurnProvider';
import { useSocial } from '../social/SocialProvider';
import { useProfile } from '../social/profiles';
import { Avatar } from '../components/Avatar';
import { ProfileModal } from '../components/ProfileModal';
import { useEffect, useState } from 'react';
import {
  FolderOpen,
  ImagePlus,
  RefreshCw,
} from 'lucide-react';
import { useLauncher } from '../store';
import { listAudioDevices, loadAudioPrefs, saveAudioPrefs } from '../social/audioDevices';
import { resolveDevice, type DeviceInfo } from '../social/model';
import { msgSoundOn, playPing, setMsgSound } from '../social/ringtone';
import { SoundCheck } from '../components/SoundCheck';
import { FlipSetting } from '../components/FlipSetting';
import { TurnSection } from '../components/TurnSection';
import { OwnerSection } from '../components/OwnerSection';
import { NickStyleSection } from '../components/NickStyleSection';
import { MinecraftNickPicker } from '../components/NickMenu';
import { settingsGroups, type SettingsGroup } from './settingsGroups';
import { STYLES, styleFx } from '../../shared/styles';
import { loadThemeScene, saveThemeScene } from '../themeScene';
import { useBubbleOverride, useEffectsMotionAllowed } from '../bubblePreference';
import { EffectSpeedSlider } from '../components/EffectSpeedSlider';
import { BubbleHint } from '../components/BubbleHint';
import type { AccentName, JavaInfo, ThemeName, StyleName } from '../../shared/types';

const GROUP_ICONS: Record<SettingsGroup, SettingsArtName> = {
  account: 'account',
  game: 'game',
  appearance: 'appearance',
  communication: 'calls',
  system: 'system',
  admin: 'admin',
};
function AudioSection(): JSX.Element {
  const [prefs, setPrefs] = useState(loadAudioPrefs);
  const [mics, setMics] = useState<DeviceInfo[]>([]);
  const [speakers, setSpeakers] = useState<DeviceInfo[]>([]);
  const [cameras, setCameras] = useState<DeviceInfo[]>([]);
  const [sound, setSound] = useState(msgSoundOn);

  const refresh = (ask = false, askCamera = false): void => {
    void listAudioDevices(ask, askCamera)
      .then((d) => {
        setMics(d.mics);
        setSpeakers(d.speakers);
        setCameras(d.cameras);
      })
      .catch(() => undefined);
  };
  useEffect(() => {
    refresh(false);
    const h = (): void => refresh(false);
    navigator.mediaDevices.addEventListener('devicechange', h);
    return () => navigator.mediaDevices.removeEventListener('devicechange', h);
  }, []);

  const pick = (key: 'mic' | 'speaker' | 'camera', id: string): void => {
    const next = { ...prefs, [key]: id };
    setPrefs(next);
    saveAudioPrefs(next);
  };

  return (
    <>
      <label>
        Микрофон
        <select
          value={resolveDevice(prefs.mic, mics)}
          onChange={(e) => pick('mic', e.target.value)}
        >
          <option value="">По умолчанию</option>
          {mics.map((d) => (
            <option key={d.id} value={d.id}>
              {d.label}
            </option>
          ))}
        </select>
      </label>
      <label>
        Динамики
        <select
          value={resolveDevice(prefs.speaker, speakers)}
          onChange={(e) => pick('speaker', e.target.value)}
        >
          <option value="">По умолчанию</option>
          {speakers.map((d) => (
            <option key={d.id} value={d.id}>
              {d.label}
            </option>
          ))}
        </select>
      </label>
      <label>
        Камера
        <select
          value={resolveDevice(prefs.camera, cameras)}
          onChange={(e) => pick('camera', e.target.value)}
        >
          <option value="">По умолчанию</option>
          {cameras.map((d) => (
            <option key={d.id} value={d.id}>
              {d.label}
            </option>
          ))}
        </select>
      </label>
      <div className="row">
        <button className="btn" onClick={() => refresh()}>
          <RefreshCw size={16} /> Обновить список
        </button>
      </div>
      <div className="row">
        <button className="btn" onClick={() => refresh(true)}>Уточнить названия микрофонов</button>
        <button className="btn" onClick={() => refresh(false, true)}>Уточнить названия камер</button>
      </div>
      <small className="muted">Уточнение названий ненадолго запрашивает доступ только к выбранному типу устройства. Можно пропустить. Выбор устройства действует сразу.</small>
      <SoundCheck className="btn" />
      <FlipSetting />
      <label className="check">
        <input
          type="checkbox"
          checked={sound}
          onChange={(e) => {
            setSound(e.target.checked);
            setMsgSound(e.target.checked);
            if (e.target.checked) playPing();
          }}
        />
        Звук новых сообщений
      </label>
    </>
  );
}

function BackgroundSection(): JSX.Element | null {
  const L = useLauncher();
  const s = L.settings;
  if (!s) return null;
  return (
    <>
      <label className="check">
        <input
          type="checkbox"
          checked={s.closeToTray}
          onChange={(e) => void L.updateSettings({ closeToTray: e.target.checked })}
        />
        Крестик сворачивает лаунчер в трей
      </label>
      <small className="muted">
        Пока лаунчер работает (даже в трее), друзья видят вас в сети и могут дозвониться. Закрытый
        полностью лаунчер звонок принять не может: друг оставит пропущенный звонок, и вы увидите его
        при следующем запуске.
      </small>
      <label className="check">
        <input
          type="checkbox"
          checked={s.autostart}
          onChange={(e) => void L.updateSettings({ autostart: e.target.checked })}
        />
        Запускать вместе с Windows (сразу в трее)
      </label>
      <label className="check">
        <input
          type="checkbox"
          checked={s.shareActivity}
          onChange={(e) => void L.updateSettings({ shareActivity: e.target.checked })}
        />
        Показывать друзьям, где я играю
      </label>
      <small className="muted">
        Версия игры, название мира, публичный адрес сервера и кнопка «Присоединиться». Локальные IP
        не публикуются. Если выключить, друзья увидят только «играет».
      </small>
      <small className="muted">
        Статистика игры: пока вы вошли в аккаунт, лаунчер сообщает создателю, сколько вы играли,
        когда и в какую сборку (версия игры и загрузчик). Адреса серверов, названия миров, чаты и IP
        не передаются. Общее число часов всех игроков показывается внизу окна.
      </small>
    </>
  );
}

/** Аватар и «о себе»: то же окно, что открывается из левой панели по своему нику. */
function ChatDataSection(): JSX.Element {
  const [auto, setAuto] = useState(autoMedia());
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  return (
    <>
      <label className="row">
        <input
          type="checkbox"
          checked={auto}
          onChange={(e) => {
            setAuto(e.target.checked);
            localStorage.setItem('timor.autoMedia', e.target.checked ? '1' : '0');
          }}
        />
        <span>Загружать фото, видео и кружки автоматически</span>
      </label>
      <small className="muted">
        Сообщения и файлы сохраняются на устройстве, поэтому чат открывается мгновенно.
      </small>
      <button
        className="btn"
        disabled={busy}
        onClick={() => {
          setBusy(true);
          void clearChatCache().finally(() => {
            setBusy(false);
            setDone(true);
          });
        }}
      >
        {done ? 'Кэш очищен' : 'Очистить кэш чатов'}
      </button>
    </>
  );
}

function MotionSection(): JSX.Element {
  const [scene,setScene]=useState(loadThemeScene);
  const [motion,setMotion]=useState(localStorage.getItem('timor.motion')!=='off');
  const [holiday,setHoliday]=useState(holidayGarlandEnabled);
  return (
    <>
      <label className="row">
        <input type="checkbox" checked={scene} onChange={(e) => { setScene(e.target.checked); saveThemeScene(e.target.checked); }} />
        <span>Рисованный фон <small className="muted">· пейзаж выбранного стиля</small></span>
      </label>
      <label className="row">
        <input
          type="checkbox"
          checked={motion}
          onChange={(e) => {
            setMotion(e.target.checked);
            localStorage.setItem('timor.motion', e.target.checked ? 'on' : 'off');
            document.documentElement.dataset.motion = e.target.checked ? 'on' : 'off';
          }}
        />
        <span>Плавные анимации</span>
      </label>
      <label className="row"><input type="checkbox" checked={holiday} onChange={e=>{setHoliday(e.target.checked);setHolidayGarlandEnabled(e.target.checked);}}/><span>Новогодняя гирлянда <small className="muted">· 1 дек. — 31 янв.</small></span></label>
  </>);
}
function BubbleOverlayOption({style}: {style: StyleName}): JSX.Element {
  const [enabled, setEnabled] = useBubbleOverride();
  const motionAllowed = useEffectsMotionAllowed();
  return <>
    <label className="row">
    <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />
    <span>Пузыри в других темах <small className="muted">· вместо обычных частиц, в цветах темы</small></span>
  </label>
    <EffectSpeedSlider style={style} active={enabled || !!styleFx(style)} />
    <BubbleHint active={motionAllowed && (enabled || styleFx(style) === 'bubbles')} />
  </>;
}
function ProfileSection(): JSX.Element {
  const S = useSocial();
  const profile = useProfile(S.uid);
  const [open, setOpen] = useState(false);
  if (S.status !== 'ready')
    return <small className="muted">Войдите в аккаунт, чтобы изменить профиль.</small>;
  return (
    <>
      <div className="row">
        <Avatar uid={S.uid} name={S.name} size={64} />
        <div className="stack grow">
          <b>{S.name}</b>
          <small className="muted">
            {profile.about || 'Фото и «о себе» видят друзья и участники ваших групп.'}
          </small>
        </div>
        <button className="btn primary" onClick={() => setOpen(true)}>
          <ImagePlus size={16} /> Изменить фото
        </button>
      </div>
      {open && <ProfileModal onClose={() => setOpen(false)} />}
    </>
  );
}

export function SettingsPage(): JSX.Element | null {
  const L = useLauncher();
  const T = useTurn();
  const s = L.settings;
  const [javaPath, setJavaPath] = useState(s?.javaPath ?? '');
  const [ram, setRam] = useState(s?.ramMb ?? 4096);
  const [totalMem, setTotalMem] = useState(16384);
  const [javas, setJavas] = useState<JavaInfo[]>([]);
  const [scanning, setScanning] = useState(false);
  const [group,setGroup]=useState<SettingsGroup>('account');

  useEffect(() => {
    void window.timor.system
      .totalMemMb()
      .then(setTotalMem)
      .catch(() => undefined);
  }, []);
  useEffect(() => {
    if (s) {
      setJavaPath(s.javaPath);
      setRam(s.ramMb);
    }
  }, [s]);

  if (!s) return null;

  const scan = async (): Promise<void> => {
    setScanning(true);
    try {
      setJavas(await window.timor.java.detect());
    } catch (e) {
      L.toast('error', (e as Error).message);
    } finally {
      setScanning(false);
    }
  };

  const maxRam = Math.max(2048, Math.floor((totalMem * 0.75) / 512) * 512);

  const showTurn=T.isAdmin||T.needsVerify;
  const groups=settingsGroups(T.isAdmin);const currentGroup=groups.find(item=>item.id===group)??groups[0]!;const activeGroup=currentGroup.id;

  return (
    <div className="page">
      <div className="page-head">
        <h1>Настройки</h1>
      </div>
      <div className="settings">
        <nav className="settings-nav" aria-label="Разделы настроек">{groups.map(item=>{
return <button key={item.id} type="button" className={`settings-nav-item${activeGroup===item.id?' active':''}`} aria-pressed={activeGroup===item.id} onClick={e=>{setGroup(item.id);e.currentTarget.closest('.main')?.scrollTo({top:0});}}><SettingsArtwork name={GROUP_ICONS[item.id]} size={30} /><span>{item.label}</span></button>;})}</nav>
        <div className="settings-group" key={activeGroup}><div className="settings-group-heading"><h2>{currentGroup.label}</h2><p className="muted small">{currentGroup.description}</p></div>
        {activeGroup==='account'&&<><Fold title="Аккаунт лаунчера" hint="Фото и «о себе»" defaultOpen>
          <ProfileSection />
        </Fold><Fold title="Игровой ник Minecraft" defaultOpen><MinecraftNickPicker/></Fold></>}
        {activeGroup==='game'&&<><Fold title="Java и производительность" defaultOpen><h3>Java</h3>
          <label>
            Путь к java.exe
            <div className="row">
              <input
                value={javaPath}
                placeholder="Автоматически (подбор и загрузка нужной версии)"
                onChange={(e) => setJavaPath(e.target.value)}
              />
              <button
                className="btn"
                onClick={() =>
                  void window.timor.system.pickJava().then((p) => {
                    if (p) setJavaPath(p);
                  })
                }
              >
                <FolderOpen size={16} /> Обзор
              </button>
            </div>
          </label>
          <div className="row">
            <button
              className="btn primary"
              onClick={() =>
                void L.updateSettings({ javaPath: javaPath.trim() }).then(
                  (ok) => ok && L.toast('success', 'Java сохранена'),
                )
              }
            >
              Сохранить
            </button>
            <button className="btn" onClick={() => void scan()} disabled={scanning}>
              <RefreshCw size={16} className={scanning ? 'spin' : ''} /> Найти Java
            </button>
          </div>
          {javas.length > 0 && (
            <ul className="javalist">
              {javas.map((j) => (
                <li key={j.path}>
                  <button onClick={() => setJavaPath(j.path)} title={j.path}>
                    Java {j.major} <small>({j.version})</small>
                    <span>{j.path}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        <div className="settings-divider"/><h3>Оперативная память</h3>
          <label>
            Выделить для игры: <b>{(ram / 1024).toFixed(1)} ГБ</b>
            <input
              type="range"
              min={1024}
              max={maxRam}
              step={512}
              value={Math.min(ram, maxRam)}
              onChange={(e) => setRam(Number(e.target.value))}
              onMouseUp={() => void L.updateSettings({ ramMb: ram })}
              onKeyUp={() => void L.updateSettings({ ramMb: ram })}
            />
          </label>
          <small className="muted">Всего в системе: {(totalMem / 1024).toFixed(1)} ГБ.</small>
        </Fold>
        <Fold title="Сборки и моды" defaultOpen><h3>Автоматическая установка модов</h3>
          <label className="check">
            <input
              type="checkbox"
              checked={s.autoMods}
              onChange={(e) => void L.updateSettings({ autoMods: e.target.checked })}
            />
            Устанавливать моды лаунчера при запуске игры
          </label>
          <small className="muted">
            Скины, игра по сети и панель звонка. Если выключить, при следующем запуске сборки
            лаунчер уберёт эти моды, а после включения вернёт. Моды сервера это не заменяет.
          </small>
        <div className="settings-divider"/><h3>Папка инстансов</h3>
          <div className="row">
            <input value={s.instancesDir} readOnly />
            <button
              className="btn"
              onClick={() =>
                void window.timor.system.pickFolder('Папка инстансов').then((p) => {
                  if (p) void L.updateSettings({ instancesDir: p });
                })
              }
            >
              <FolderOpen size={16} /> Изменить
            </button>
          </div>
          <small className="muted">Существующие инстансы не переносятся автоматически.</small>
          <h3>Управление</h3>
          <label>
            Базовая сборка (из неё берётся управление)
            <SourceSelect
              value={s.baseInstanceId ?? ''}
              empty="Не выбрана"
              onChange={(id) => void L.updateSettings({ baseInstanceId: id || null })}
            />
          </label>
          <label className="check">
            <input
              type="checkbox"
              checked={s.autoTransfer}
              disabled={!s.baseInstanceId}
              onChange={(e) => void L.updateSettings({ autoTransfer: e.target.checked })}
            />
            Переносить в новые сборки автоматически
          </label>
          <PartChecks
            value={s.transferParts}
            onChange={(transferParts) => void L.updateSettings({ transferParts })}
          />
        </Fold></>}
        {activeGroup==='appearance'&&<><Fold title="Темы и эффекты" defaultOpen><p className="muted small">Тема — для всех стилей, акцент — только для классического оформления.</p>
          <div className="seg" role="radiogroup" aria-label="Тема">
            {(['dark', 'light'] as ThemeName[]).map((t) => (
              <button
                key={t}
                role="radio"
                aria-checked={s.theme === t}
                className={s.theme === t ? 'on' : ''}
                onClick={() => void L.updateSettings({ theme: t })}
              >
                {t === 'dark' ? 'Тёмная' : 'Светлая'}
              </button>
            ))}
          </div>
          <div className="style-grid" role="radiogroup" aria-label="Стиль">
            {STYLES.map((st) => (
              <button
                key={st.id}
                role="radio"
                aria-checked={s.style === st.id}
                className={`style-tile${s.style === st.id ? ' on' : ''}`}
                onClick={() => void L.updateSettings({ style: st.id })}
              >
                <i data-theme-preview={st.id} aria-hidden="true" />
                {st.label}
              </button>
            ))}
          </div>
          {s.style === 'classic' && (
            <div className="seg" role="radiogroup" aria-label="Акцент">
              {(['green', 'amber', 'blue'] as AccentName[]).map((a) => (
                <button
                  key={a}
                  role="radio"
                  aria-checked={s.accent === a}
                  className={s.accent === a ? 'on' : ''}
                  onClick={() => void L.updateSettings({ accent: a })}
                >
                  <i className={`swatch ${a}`} />{' '}
                  {a === 'green' ? 'Зелёный' : a === 'amber' ? 'Янтарный' : 'Синий'}
                </button>
              ))}
            </div>
          )}
        <div className="settings-divider"/><MotionSection/><BubbleOverlayOption style={s.style}/></Fold><Fold title="Имя в чатах" defaultOpen>
          <NickStyleSection />
        </Fold></>}
        {activeGroup==='communication'&&<><Fold title="Микрофон, динамики и камера">
          <AudioSection />
        </Fold><Fold title="Чаты и данные" defaultOpen>
          <ChatDataSection />
        </Fold></>}
        {activeGroup==='system'&&<><Fold title="Работа в фоне и игровая активность" defaultOpen>
          <BackgroundSection />
        </Fold><Fold title="Подключение" defaultOpen>
          <ConnectionSection className="stack" />
        {showTurn&&<><div className="settings-divider"/><h3>Сеть звонков (TURN)</h3>
            <TurnSection />
          </>}</Fold></>}
        {activeGroup==='admin'&&T.isAdmin&&<><Fold title="Управление аккаунтами" defaultOpen>
            <AccountManager />
          </Fold><Fold title="ПИН-код и доступ">
            <GatePin />
          </Fold><Fold title="Пранки">
            <OwnerSection />
          </Fold></>}
        </div>
      </div>
    </div>
  );
}
