import { useEffect, useRef, useState } from 'react';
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
    { key: 'notifications', Icon: Bell, title: 'Уведомления', text: 'Входящие вызовы в фоне и пропущенные звонки.' },
    { key: 'mic', Icon: Mic, title: 'Микрофон', text: 'Звонки и голосовые сообщения.' },
    { key: 'camera', Icon: Camera, title: 'Камера', text: 'Видеозвонки и кружочки.' },
    ...(state?.fullscreenRequired ? [{ key: 'fullscreen', Icon: PhoneIncoming, title: 'Полноэкранный звонок', text: 'Показывает вызов на заблокированном экране.' }] as const : []),
  ] as const;
  return <div className="permission-checklist" aria-busy={busy}>
    {rows.map(({key, Icon, title, text}) => <div key={key} className="permission-row">
      <Icon aria-hidden="true" size={20} />
      <div><b>{title}</b><small>{text}</small></div>
      {state?.[key] ? <Check className="permission-granted" role="img" aria-label={`${title}: разрешено`} size={21} /> :
        <button type="button" aria-label={`Разрешить: ${title}`} disabled={busy || !state} onClick={() => void request(key)}>{state ? 'Разрешить' : '…'}</button>}
    </div>)}
    {note && <small role="status">{note}</small>}
  </div>;
}

export function PermissionOnboarding({ onClose }: { onClose(): void }): JSX.Element {
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const sheet = useRef<HTMLElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    title.current?.focus({ preventScroll: true });
    const back = (event: Event): void => { event.preventDefault(); closeRef.current(); };
    const key = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') { event.preventDefault(); closeRef.current(); return; }
      if (event.key !== 'Tab') return;
      const buttons = Array.from(sheet.current?.querySelectorAll<HTMLButtonElement>('button:not([disabled])') ?? []);
      const first = buttons[0], last = buttons[buttons.length - 1];
      if (!first || !last) return;
      const active = document.activeElement;
      if (event.shiftKey && (active === first || !buttons.some(button => button === active))) {
        event.preventDefault(); last.focus();
      } else if (!event.shiftKey && active === last) {
        event.preventDefault(); first.focus();
      }
    };
    window.addEventListener('timor-back', back);
    window.addEventListener('keydown', key);
    return () => {
      window.removeEventListener('timor-back', back);
      window.removeEventListener('keydown', key);
      if (previous?.isConnected) previous.focus({ preventScroll: true });
    };
  }, []);
  return <div className="permissions-overlay" role="dialog" aria-modal="true" aria-labelledby="permissions-title" aria-describedby="permissions-description">
    <section className="permissions-sheet" ref={sheet}>
      <header className="permissions-header">
        <ShieldCheck className="permissions-symbol" size={27} aria-hidden="true" />
        <h2 id="permissions-title" ref={title} tabIndex={-1}>Разрешения</h2>
      </header>
      <div className="permissions-body">
        <p id="permissions-description">Выберите нужные функции. Можно всё пропустить и настроить позже. Камера и микрофон не включаются сами.</p>
        <PermissionChecklist />
      </div>
      <footer className="permissions-footer">
        <button className="permissions-skip" type="button" onClick={onClose}>Не сейчас</button>
        <button className="primary permissions-done" type="button" onClick={onClose}>Готово</button>
      </footer>
    </section>
  </div>;
}
