import { ServicePreviewSetting } from '../renderer/components/ServicePreview';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ChevronDown, ChevronLeft, ChevronRight, LogOut, Mic, RefreshCw, Trash2, type LucideIcon } from 'lucide-react';
import { Avatar } from '../renderer/components/Avatar';
import { SettingsArtwork, type SettingsArtName } from '../renderer/components/SettingsArtwork';
import { ConnectionSection } from '../renderer/components/ConnectionSection';
import { TurnRelayCheck } from '../renderer/components/TurnRelayCheck';
import { FlipSetting } from '../renderer/components/FlipSetting';
import { GatePin } from '../renderer/social/Gate';
import { AccountManager } from '../renderer/components/AccountManager';
import { SoundCheck } from '../renderer/components/SoundCheck';
import { listAudioDevices, loadAudioPrefs, saveAudioPrefs } from '../renderer/social/audioDevices';
import type { DeviceInfo } from '../renderer/social/model';
import { useSocial } from '../renderer/social/SocialProvider';
import { auth } from '../renderer/social/firebase';
import { APP_VERSION, BUILD_REPO } from '../shared/config';
import { STYLES } from '../shared/styles';
import { cleanupUpdates, installUpdate, openAccountsWebsite } from './native';
import { PermissionChecklist } from './PermissionChecklist';
import { ProfileEdit } from './ProfileEdit';
import { MobileAppearance, useMobileAppearance } from './AppearancePanel';
import { latestApk } from './update';
import { updateCheckMessage } from '../shared/updateCheck';
import type { AndroidUpdate } from './updateChannel';
import './mobile-settings.css';

type SettingsPage = 'appearance' | 'calls' | 'connection' | 'updates' | 'admin';
const TITLES: Record<SettingsPage, string> = {
  appearance: 'Оформление', calls: 'Звонки и звук', connection: 'Подключение',
  updates: 'Обновления', admin: 'Управление',
};

function Section({ title, art, hint, children }: { title?: string; art?: SettingsArtName; hint?: string; children: ReactNode }): JSX.Element {
  return (
    <section className="settings-section" aria-label={title}>
      {title && <h3 className={art ? "settings-heading-with-art" : undefined}>{art && <SettingsArtwork name={art} size={24} />}{title}</h3>}
      <div className="settings-list">{children}</div>
      {hint && <p className="settings-note" role="status">{hint}</p>}
    </section>
  );
}

function Action({ icon: Icon, art, title, hint, danger, disabled, destination, onClick }: {
  icon?: LucideIcon;
  art?: SettingsArtName;
  title: string;
  hint?: string;
  danger?: boolean;
  disabled?: boolean;
  destination?: SettingsPage;
  onClick(): void;
}): JSX.Element {
  return (
    <button className={`settings-row${danger ? ' settings-danger' : ''}`} type="button"
      data-settings-page={destination} disabled={disabled} onClick={onClick}>
      {art ? <SettingsArtwork name={art} size={30} /> : Icon && <Icon className="settings-row-icon" size={21} strokeWidth={1.8} aria-hidden="true" />}
      <span className="settings-row-text">
        <b>{title}</b>{hint && <small>{hint}</small>}
      </span>
      {destination && <ChevronRight className="settings-chevron" size={18} aria-hidden="true" />}
    </button>
  );
}

export function SettingsTab(): JSX.Element {
  const S = useSocial();
  const appearance = useMobileAppearance();
  const owner = auth.currentUser?.emailVerified === true && auth.currentUser.email?.toLowerCase() === 'boxtimur003@gmail.com';
  const [page, setPage] = useState<SettingsPage | null>(null);
  const [mics, setMics] = useState<DeviceInfo[]>([]);
  const [mic, setMic] = useState(() => loadAudioPrefs().mic);
  const [note, setNote] = useState('');
  const [updateBusy, setUpdateBusy] = useState(false);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [foundUpdate, setFoundUpdate] = useState<AndroidUpdate | null>(null);
  const [editing, setEditing] = useState(false);
  const scroll = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const previous = useRef<SettingsPage | null>(null);
  const rootScroll = useRef(0);

  const open = (next: SettingsPage): void => {
    rootScroll.current = scroll.current?.scrollTop ?? 0;
    previous.current = next;
    setPage(next);
  };
  useEffect(() => {
    if (page) {
      scroll.current?.scrollTo(0, 0);
      heading.current?.focus({ preventScroll: true });
    } else if (previous.current) {
      scroll.current?.scrollTo(0, rootScroll.current);
      scroll.current?.querySelector<HTMLButtonElement>(`[data-settings-page="${previous.current}"]`)?.focus({ preventScroll: true });
    }
  }, [page]);
  useEffect(() => {
    const back = (event: Event): void => {
      if (editing) { event.preventDefault(); setEditing(false); }
      else if (page) { event.preventDefault(); setPage(null); }
    };
    window.addEventListener('timor-back', back);
    return () => window.removeEventListener('timor-back', back);
  }, [editing, page]);

  useEffect(() => {
    if (page !== 'calls') return;
    let active = true;
    const refresh = (): void => { void listAudioDevices(false).then((d) => { if (active) setMics(d.mics); }, () => undefined); };
    refresh();
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('focus', refresh);
    return () => {
      active = false;
      document.removeEventListener('visibilitychange', refresh);
      window.removeEventListener('focus', refresh);
    };
  }, [page]);

  const update = async (): Promise<void> => {
    if (updateBusy) return;
    setUpdateBusy(true);
    setCheckingUpdate(true);
    setFoundUpdate(null);
    setNote('Проверяю обновления…');
    try {
      const found = await latestApk();
      if (!found) { setNote('Для вашей версии приложения новых обновлений нет.'); return; }
      setFoundUpdate(found);
      setNote(`Доступна версия ${found.version}.`);
    } catch (e) {
      setNote(updateCheckMessage(e));
    } finally { setCheckingUpdate(false); setUpdateBusy(false); }
  };
  const download = async (): Promise<void> => {
    if (updateBusy || !foundUpdate) return;
    setUpdateBusy(true);
    setNote(`Скачиваю ${foundUpdate.version}…`);
    try { await installUpdate(foundUpdate.url); setNote(''); }
    catch (e) { setNote((e as Error).message); }
    finally { setUpdateBusy(false); }
  };
  const cleanup = async (): Promise<void> => {
    if (updateBusy) return;
    setUpdateBusy(true);
    try {
      const r = await cleanupUpdates();
      setNote(`Освобождено ${(r.freed / 1048576).toFixed(1)} МБ`);
    } catch { setNote('Не удалось удалить.'); }
    finally { setUpdateBusy(false); }
  };
  const styleLabel = STYLES.find((style) => style.id === appearance.style)?.label ?? 'Классика';

  return (
    <>
      <div className="scroll settings settings-hub" ref={scroll}>
        {!page ? (
          <div className="settings-content" key="hub">
            <button type="button" className="settings-profile" aria-label="Изменить профиль" onClick={() => setEditing(true)}>
              <Avatar uid={S.uid} name={S.name ?? ''} size={52} />
              <span className="settings-row-text">
                <b title={S.name}>{S.name || 'Мой профиль'}</b>
                <small>Фото и информация о себе</small>
              </span>
              <ChevronRight className="settings-chevron" size={18} aria-hidden="true" />
            </button>
            <Section title="Приложение" art="system">
              <Action art="appearance" title="Оформление" hint={`${styleLabel} · ${appearance.theme === 'dark' ? 'Тёмная' : 'Светлая'}`}
                destination="appearance" onClick={() => open('appearance')} />
              <Action art="calls" title="Звонки и звук" hint="Уведомления, микрофон, камера"
                destination="calls" onClick={() => open('calls')} />
              <Action art="connection" title="Подключение" hint="Проверка сети и серверов"
                destination="connection" onClick={() => open('connection')} />
              <Action art="updates" title="Обновления" hint={`Версия ${APP_VERSION}`}
                destination="updates" onClick={() => open('updates')} />
            </Section>
            <Section title="Чаты"><ServicePreviewSetting /></Section>
            <Section title="Аккаунт" art="account">
              {owner && <Action art="admin" title="Управление" hint="Доступ и аккаунты" destination="admin" onClick={() => open('admin')} />}
              <Action icon={LogOut} title="Выйти из аккаунта" danger onClick={() => void S.logout()} />
            </Section>
          </div>
        ) : (
          <div className="settings-content settings-detail" key={page}>
            <div className="settings-detail-heading">
              <button type="button" className="settings-back" aria-label="Назад к настройкам" onClick={() => setPage(null)}><ChevronLeft size={24} /></button>
              <SettingsArtwork name={page} size={28} />
              <h2 tabIndex={-1} ref={heading}>{TITLES[page]}</h2>
            </div>
            {page === 'appearance' && <MobileAppearance />}
            {page === 'calls' && <>
              <Section title="Разрешения" hint="Можно менять в любое время. Для демонстрации экрана Android каждый раз запрашивает подтверждение.">
                <PermissionChecklist />
              </Section>
              <Section title="Микрофон и камера">
                <label className="settings-row settings-select">
                  <Mic className="settings-row-icon" size={21} strokeWidth={1.8} aria-hidden="true" />
                  <span className="settings-row-text">
                    <b>Микрофон</b>
                    <small>{mics.find((d) => d.id === mic)?.label ?? 'По умолчанию'}</small>
                  </span>
                  <ChevronDown size={18} className="settings-chevron" aria-hidden="true" />
                  <select aria-label="Микрофон" value={mic} onChange={(e) => { setMic(e.target.value); saveAudioPrefs({ ...loadAudioPrefs(), mic: e.target.value }); }}>
                    <option value="">По умолчанию</option>
                    {mics.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}
                  </select>
                </label>
                <div className="sound settings-sound"><SoundCheck className="rowbtn" /></div>
                <FlipSetting />
              </Section>
            </>}
            {page === 'connection' && <Section title="Диагностика сети"><ConnectionSection className="conn" /><TurnRelayCheck className="rowbtn" /></Section>}
            {page === 'updates' && <Section title={`Установлена версия ${APP_VERSION}`} hint={note || (!BUILD_REPO ? "Обновления недоступны в этой сборке." : undefined)}>
              <Action icon={RefreshCw} title={checkingUpdate ? "Проверяю…" : "Проверить обновления"} disabled={!BUILD_REPO || updateBusy} onClick={() => void update()} />
              {foundUpdate && <Action icon={RefreshCw} title={`Скачать ${foundUpdate.version}`} disabled={updateBusy} onClick={() => void download()} />}
              <Action icon={Trash2} title="Удалить скачанные файлы" hint="Освободить место после обновления"
                disabled={updateBusy} onClick={() => void cleanup()} />
            </Section>}
            {page === 'admin' && owner && <div className="settings-admin"><GatePin /><AccountManager openWebsite={openAccountsWebsite} /></div>}
          </div>
        )}
      </div>
      {editing && <ProfileEdit onClose={() => setEditing(false)} />}
    </>
  );
}
