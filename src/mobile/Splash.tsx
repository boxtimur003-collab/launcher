import { useLauncherIcon } from './launcherIcon';
import './startup.css';

export function Pickaxe({ size = 120 }: { size?: number }): JSX.Element {
  const icon = useLauncherIcon();
  return <img className="pickaxe" src={icon.image} alt="" draggable={false} width={size} height={size} />;
}

/** A short entrance plays only while work is pending; there is no minimum wait. */
export function StartupMark({ size = 84 }: { size?: number }): JSX.Element {
  const icon = useLauncherIcon();
  return <span className={`startup-art startup-art-${icon.id}`} style={{ width: size, height: size }} aria-hidden="true">
    <span className="startup-halo" /><img src={icon.image} alt="" draggable={false} />
  </span>;
}
export function LoginProgress({ label = 'Подключаем аккаунт…' }: { label?: string }): JSX.Element {
  return <div className="login-progress" role="status">
    <StartupMark size={60} /><span>{label}</span><span className="startup-progress" aria-hidden="true" />
  </div>;
}
export function Splash({ ready }: { ready: boolean }): JSX.Element | null {
  if (ready) return null;
  return <div className="splash" role="status" aria-label="Подключаем аккаунт">
    <div className="pick-stage"><StartupMark /><b>Тимор лаунчер</b>
      <span className="startup-progress" aria-hidden="true" /><small>Подключаем аккаунт…</small>
    </div>
  </div>;
}
