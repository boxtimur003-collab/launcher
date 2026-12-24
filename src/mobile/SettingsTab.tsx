import { useEffect, useState, type ReactNode } from 'react';
import { ChevronDown, ImagePlus, LogOut, Mic, PhoneIncoming, RefreshCw, Trash2, type LucideIcon } from 'lucide-react';
import { Avatar } from '../renderer/components/Avatar';
import { ConnectionSection } from '../renderer/components/ConnectionSection';
import { FlipSetting } from '../renderer/components/FlipSetting';
import { GatePin } from '../renderer/social/Gate';
import { AccountManager } from '../renderer/components/AccountManager';
import { SoundCheck } from '../renderer/components/SoundCheck';
import { listAudioDevices, loadAudioPrefs, saveAudioPrefs } from '../renderer/social/audioDevices';
import type { DeviceInfo } from '../renderer/social/model';
import { useSocial } from '../renderer/social/SocialProvider';
import { APP_VERSION, BUILD_REPO } from '../shared/config';
import { cleanupUpdates, installUpdate, showIncomingCallPermissionSettings, canUseIncomingCallFullscreen } from './native';
import { ProfileEdit } from './ProfileEdit';
import { MobileAppearance } from './AppearancePanel';
import { latestApk } from './update';

/** Цветной значок слева от пункта. */
function Chip({ icon: Icon, tint }: { icon: LucideIcon; tint: string }): JSX.Element {
  return (
    <span className="chip" style={{ background: `${tint}29`, color: tint }}>
      <Icon size={20} />
    </span>
  );
}

function Section(props: { title: string; hint?: string; children: ReactNode }): JSX.Element {
  return (
    <section>
      <h3>{props.title}</h3>
      <div className="gcard">{props.children}</div>
      {props.hint && <p className="sect-hint">{props.hint}</p>}
    </section>
  );
}

function Action(props: {
  icon: LucideIcon;
  tint: string;
  title: string;
  hint?: string;
  danger?: boolean;
  disabled?: boolean;
  onClick(): void;
}): JSX.Element {
  return (
    <button
      className={`srow${props.danger ? ' danger-row' : ''}`}
      disabled={props.disabled}
      onClick={props.onClick}
    >
      <Chip icon={props.icon} tint={props.tint} />
      <span className="row-main">
        <b>{props.title}</b>
        {props.hint && <small>{props.hint}</small>}
      </span>
    </button>
  );
}

export function SettingsTab(): JSX.Element {
  const S = useSocial();
  const [mics, setMics] = useState<DeviceInfo[]>([]);
  const [mic, setMic] = useState(() => loadAudioPrefs().mic);
  const [note, setNote] = useState('');
  const [editing, setEditing] = useState(false);
  const [fullScreen, setFullScreen] = useState<boolean | null>(null);
  const [callNote, setCallNote] = useState('');
  useEffect(() => {
    const refresh = (): void => {
      void canUseIncomingCallFullscreen().then(setFullScreen).catch(() => setFullScreen(null));
    };
    refresh();
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('focus', refresh);
    return () => {
      document.removeEventListener('visibilitychange', refresh);
      window.removeEventListener('focus', refresh);
    };
  }, []);

  useEffect(() => {
    void listAudioDevices(true).then((d) => setMics(d.mics));
  }, []);

  const update = async (): Promise<void> => {
    setNote('Проверяю…');
    try {
      const found = await latestApk();
      if (!found) return setNote('У вас последняя версия.');
      setNote(`Скачиваю ${found.version}…`);
      await installUpdate(found.url);
      setNote('');
    } catch (e) {
      setNote((e as Error).message);
    }
  };

  return (
    <div className="scroll settings">
      {editing && <ProfileEdit onClose={() => setEditing(false)} />}
      <div className="profile">
        <button className="profile-av" aria-label="Изменить фото профиля" onClick={() => setEditing(true)}>
          <Avatar uid={S.uid} name={S.name ?? ''} size={88} />
          <span className="profile-cam">
            <ImagePlus size={15} />
          </span>
        </button>
        <h2>{S.name}</h2>
        <small>Тимор лаунчер {APP_VERSION}</small>
      </div>

      <GatePin />
      <AccountManager />
      <Section title="Профиль">
        <Action
          icon={ImagePlus}
          tint="#af52de"
          title="Фото профиля и «о себе»"
          hint="Своё фото или готовый аватар"
          onClick={() => setEditing(true)}
        />
      </Section>

      <Section title="Оформление" hint="Живые эффекты автоматически выключены при уменьшении системной анимации.">
        <MobileAppearance />
      </Section>

      <Section title="Звонки" hint={callNote || "Android может требовать отдельное разрешение для полноэкранного входящего вызова."}>
        <Action
          icon={PhoneIncoming}
          tint="#34c759"
          title="Входящие поверх экрана"
          hint={fullScreen === true ? 'Разрешено' : 'Разрешить открытие при входящем звонке'}
          onClick={() => void showIncomingCallPermissionSettings().catch(() => setCallNote('Откройте настройки уведомлений Android.'))}
        />
      </Section>

      <Section title="Звук и камера">
        <label className="srow">
          <Chip icon={Mic} tint="#2ea6ff" />
          <span className="row-main">
            <b>Микрофон</b>
            <small className="accent">{mics.find((d) => d.id === mic)?.label ?? 'По умолчанию'}</small>
            <select
              aria-label="Микрофон"
              value={mic}
              onChange={(e) => {
                setMic(e.target.value);
                saveAudioPrefs({ ...loadAudioPrefs(), mic: e.target.value });
              }}
            >
              <option value="">По умолчанию</option>
              {mics.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.label}
                </option>
              ))}
            </select>
          </span>
          <ChevronDown size={18} className="row-end" />
        </label>
        <div className="sound">
          <SoundCheck className="rowbtn" />
        </div>
        <FlipSetting />
      </Section>

      <Section title="Подключение">
        <ConnectionSection className="conn" />
      </Section>

      <Section title="Обновления" hint={note || undefined}>
        <Action
          icon={RefreshCw}
          tint="#34c759"
          title="Проверить обновления"
          hint={`Сейчас установлена ${APP_VERSION}`}
          disabled={!BUILD_REPO}
          onClick={() => void update()}
        />
        <Action
          icon={Trash2}
          tint="#ff9f0a"
          title="Удалить скачанные файлы"
          hint="Освободит место после обновления"
          onClick={() =>
            void cleanupUpdates().then(
              (r) => setNote(`Освобождено ${(r.freed / 1048576).toFixed(1)} МБ`),
              () => setNote('Не удалось удалить.'),
            )
          }
        />
      </Section>

      <Section title="Аккаунт">
        <Action
          icon={LogOut}
          tint="#ff453a"
          title="Выйти из аккаунта"
          hint={S.name ? `Вы вошли как ${S.name}` : undefined}
          danger
          onClick={() => void S.logout()}
        />
      </Section>
    </div>
  );
}
