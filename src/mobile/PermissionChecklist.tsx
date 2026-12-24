import { useEffect, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { Bell, Camera, Check, Mic, PhoneIncoming, ShieldCheck } from 'lucide-react';
import { permissionOverview, requestFeaturePermission, showIncomingCallPermissionSettings, type PermissionOverview, type FeaturePermission } from './native';
import './permissions.css';

const SEEN = 'timor.permissions.explained.v1';
export function shouldExplainPermissions(): boolean {
  if (!Capacitor.isNativePlatform()) return false;
  try { return localStorage.getItem(SEEN) !== '1'; } catch { return true; }
}
export function rememberPermissionExplanation(): void {
  try { localStorage.setItem(SEEN, '1'); } catch { /* settings remain available */ }
}

export function PermissionChecklist(): JSX.Element | null {
  const [state, setState] = useState<PermissionOverview | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  useEffect(() => {
    let active = true;
    const refresh = (): void => {
      if (document.visibilityState === 'hidden') return;
      void permissionOverview().then(value => { if (active) setState(value); }, () => {
        if (active) setNote('Статус недоступен. Разрешения можно изменить в настройках Android.');
      });
    };
    refresh();
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      active = false;
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, []);
  if (!Capacitor.isNativePlatform()) return null;

  const request = async (feature: FeaturePermission | 'fullscreen'): Promise<void> => {
    setBusy(true); setNote('');
    try {
      if (feature === 'fullscreen') await showIncomingCallPermissionSettings();
      else setState(await requestFeaturePermission(feature));
    } catch { setNote('Откройте настройки разрешений приложения в Android.'); }
    finally { setBusy(false); }
  };
  const rows = [
    { key: 'notifications', Icon: Bell, title: 'Уведомления', text: 'Входящие и пропущенные вызовы в фоне.' },
    { key: 'mic', Icon: Mic, title: 'Микрофон', text: 'Разговоры и голосовые сообщения.' },
    { key: 'camera', Icon: Camera, title: 'Камера', text: 'Видеозвонки и видеосообщения.' },
    ...(state?.fullscreenRequired ? [{ key: 'fullscreen', Icon: PhoneIncoming, title: 'Полноэкранный звонок', text: 'Открытие входящего вызова на заблокированном экране.' }] as const : []),
  ] as const;
  return <div className="permission-checklist">
    {rows.map(({key, Icon, title, text}) => <div key={key} className="permission-row">
      <Icon aria-hidden="true" size={20} />
      <div><b>{title}</b><small>{text}</small></div>
      {state?.[key] ? <Check className="permission-granted" aria-label="Разрешено" size={21} /> :
        <button type="button" disabled={busy || !state} onClick={() => void request(key)}>{state ? 'Разрешить' : '…'}</button>}
    </div>)}
    {note && <small role="status">{note}</small>}
  </div>;
}

export function PermissionOnboarding({ onClose }: { onClose(): void }): JSX.Element {
  useEffect(() => {
    const back = (event: Event): void => { event.preventDefault(); onClose(); };
    window.addEventListener('timor-back', back);
    return () => window.removeEventListener('timor-back', back);
  }, [onClose]);
  return <div className="permissions-overlay" role="dialog" aria-modal="true" aria-labelledby="permissions-title">
    <section className="permissions-sheet">
      <ShieldCheck className="permissions-symbol" size={32} />
      <h2 id="permissions-title">Настроим разрешения?</h2>
      <p>Выберите нужные функции. Можно пропустить всё и изменить выбор позже в настройках. Камера и микрофон не включаются сами.</p>
      <PermissionChecklist />
      <button className="primary" type="button" onClick={onClose}>Готово</button>
      <button type="button" onClick={onClose}>Не сейчас</button>
    </section>
  </div>;
}
