import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { STYLES, isStyleName, styleFx } from '../shared/styles';
import type { StyleName } from '../shared/types';
import { StyleFx } from '../renderer/components/StyleFx';

const KEY = 'timor.mobile.appearance';
interface Preference { style: StyleName; motion: boolean }
function load(): Preference {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    return { style: isStyleName(saved.style) ? saved.style : 'classic', motion: saved.motion !== false };
  } catch {
    return { style: 'classic', motion: true };
  }
}

const AppearanceContext = createContext<Preference & { update(patch: Partial<Preference>): void }>({
  style: 'classic', motion: true, update: () => undefined,
});

export function MobileAppearanceProvider({ children }: { children: ReactNode }): JSX.Element {
  const [prefs, setPrefs] = useState(load);
  useEffect(() => {
    document.documentElement.dataset.mobileStyle = prefs.style;
    try { localStorage.setItem(KEY, JSON.stringify(prefs)); } catch { /* session only */ }
  }, [prefs]);
  const fx = styleFx(prefs.style);
  return (
    <AppearanceContext.Provider value={{ ...prefs, update: patch => setPrefs(prev => ({ ...prev, ...patch })) }}>
      {children}
      {prefs.motion && fx && <StyleFx kind={fx} />}
    </AppearanceContext.Provider>
  );
}

export function MobileAppearance(): JSX.Element {
  const prefs = useContext(AppearanceContext);
  return (
    <>
      <div className="mobile-style-grid" role="radiogroup" aria-label="Стиль оформления">
        {STYLES.map(style => (
          <button key={style.id} role="radio" aria-checked={prefs.style === style.id}
            className={prefs.style === style.id ? 'on' : ''} onClick={() => prefs.update({ style: style.id })}>
            <span style={{ background: style.swatch }} aria-hidden="true" />
            <strong>{style.label}</strong>
          </button>
        ))}
      </div>
      <label className="srow mobile-style-motion">
        <span className="row-main"><b>Живой фон</b><small>Падающие детали и лопающиеся пузыри</small></span>
        <input type="checkbox" checked={prefs.motion} onChange={e => prefs.update({ motion: e.target.checked })} />
      </label>
    </>
  );
}
