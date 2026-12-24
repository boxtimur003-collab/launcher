import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { STYLES, styleFx } from '../shared/styles';
import { DEFAULT_APPEARANCE, type MobileAppearance as Preference } from '../shared/mobileAppearance';
import { loadMobileAppearance, saveMobileAppearance } from './appearance';
import { StyleFx } from '../renderer/components/StyleFx';

const AppearanceContext = createContext<Preference & { update(patch: Partial<Preference>): void }>({
  ...DEFAULT_APPEARANCE, update: () => undefined,
});

export function MobileAppearanceProvider({ children }: { children: ReactNode }): JSX.Element {
  const [prefs, setPrefs] = useState(loadMobileAppearance);
  useEffect(() => {
    saveMobileAppearance(prefs);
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
      <div className="mobile-appearance">
        <div className="appearance-seg" role="radiogroup" aria-label="Тема">
          {(['dark', 'light'] as const).map(theme => <button key={theme} role="radio" aria-checked={prefs.theme === theme}
            className={prefs.theme === theme ? 'on' : ''} onClick={() => prefs.update({ theme })}>{theme === 'dark' ? 'Тёмная' : 'Светлая'}</button>)}
        </div>
        <div className="mobile-style-grid" role="radiogroup" aria-label="Стиль оформления">
        {STYLES.map(style => (
          <button key={style.id} role="radio" aria-checked={prefs.style === style.id}
            className={prefs.style === style.id ? 'on' : ''} onClick={() => prefs.update({ style: style.id })}>
            <span style={{ background: style.swatch }} aria-hidden="true" />
            <strong>{style.label}</strong>
          </button>
        ))}
        </div>
        {prefs.style === 'classic' && <div className="appearance-seg" role="radiogroup" aria-label="Акцент">
          {(['green', 'amber', 'blue'] as const).map(accent => <button key={accent} role="radio" aria-checked={prefs.accent === accent}
            className={prefs.accent === accent ? 'on' : ''} onClick={() => prefs.update({ accent })}><i className={`accent-swatch ${accent}`} />
            {accent === 'green' ? 'Зелёный' : accent === 'amber' ? 'Янтарный' : 'Синий'}</button>)}
        </div>}
      </div>
      <label className="srow mobile-style-motion">
        <span className="row-main"><b>Живой фон</b><small>Падающие детали и лопающиеся пузыри</small></span>
        <input type="checkbox" checked={prefs.motion} onChange={e => prefs.update({ motion: e.target.checked })} />
      </label>
    </>
  );
}
