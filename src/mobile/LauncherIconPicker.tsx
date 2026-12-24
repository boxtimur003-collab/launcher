import { useEffect, useState } from 'react';
import { Check } from 'lucide-react';
import { APP_ICONS, chooseLauncherIcon, syncLauncherIcon, useLauncherIcon, type AppIconId } from './launcherIcon';

export function LauncherIconPicker(): JSX.Element {
  const active = useLauncherIcon();
  const [available, setAvailable] = useState<boolean | null>(null);
  const [pending, setPending] = useState<AppIconId | null>(null);
  const [note, setNote] = useState('');
  useEffect(() => { void syncLauncherIcon().then(setAvailable); }, []);
  async function choose(id: AppIconId): Promise<void> {
    if (pending || id === active.id || available !== true) return;
    setPending(id); setNote('');
    try {
      await chooseLauncherIcon(id);
      setNote('Готово. Домашний экран Android может обновить значок чуть позже.');
    } catch (error) {
      await syncLauncherIcon();
      setNote(error instanceof Error ? error.message : 'Не удалось изменить значок.');
    } finally { setPending(null); }
  }
  return <section className="settings-section app-icon-settings" aria-label="Значок приложения">
    <h3>Значок и заставка</h3>
    <p className="settings-note">Выберите значок домашнего экрана. Заставка входа подстроится под него.</p>
    <div className="app-icon-grid" role="radiogroup" aria-label="Значок приложения">
      {APP_ICONS.map(icon => <button key={icon.id} type="button" role="radio" aria-checked={active.id === icon.id}
        disabled={available !== true || pending !== null} className={active.id === icon.id ? 'on' : ''}
        onClick={() => void choose(icon.id)}>
        <span className="app-icon-preview"><img src={icon.image} alt="" />{active.id === icon.id && <i><Check size={12}/></i>}</span>
        <span>{icon.title}</span>
      </button>)}
    </div>
    {available === false && <p className="settings-note">Смена значка доступна в новой версии Android-приложения.</p>}
    {pending && <p role="status" className="settings-note">Меняем значок…</p>}
    {note && <p role="status" className="settings-note">{note}</p>}
  </section>;
}
