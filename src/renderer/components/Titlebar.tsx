import { Minus, Square, X } from 'lucide-react';
import { BrandPickaxe } from './BrandPickaxe';
import { useLauncher } from '../store';
import { NickMenu } from './NickMenu';
import { DownloadCenter } from './DownloadCenter';
import { DISCORD_URL, NEWS_URL, SUPPORT_URL } from '../../shared/config';

export function Titlebar(): JSX.Element {
  const { settings } = useLauncher();
  const open = (url: string) => () => void window.timor.system.openExternal(url);
  const macos = settings?.style === 'macos';
  const minimize = <button key="minimize" onClick={() => void window.timor.window.minimize()} aria-label="Свернуть"><Minus size={16} /></button>;
  const maximize = <button key="maximize" onClick={() => void window.timor.window.toggleMaximize()} aria-label="Развернуть"><Square size={13} /></button>;
  const close = <button key="close" className="close" onClick={() => void window.timor.window.close()} aria-label="Закрыть"><X size={17} /></button>;
  const windowButtons = <div className="winbtns no-drag">{macos ? [close, minimize, maximize] : [minimize, maximize, close]}</div>;
  return (
    <header className="titlebar">
      {macos && windowButtons}
      <div className="brand">
        <BrandPickaxe style={settings?.style} />
        <span className="brand-name">
          Тимор <b>лаунчер</b>
        </span>
      </div>
      <nav className="toplinks no-drag" aria-label="Ссылки и загрузки">
        {NEWS_URL && <button onClick={open(NEWS_URL)}>Новости</button>}
        {SUPPORT_URL && <button onClick={open(SUPPORT_URL)}>Поддержка</button>}
        {DISCORD_URL && <button onClick={open(DISCORD_URL)}>Discord</button>}
        <DownloadCenter />
      </nav>
      <NickMenu />
      {!macos && windowButtons}
    </header>
  );
}
