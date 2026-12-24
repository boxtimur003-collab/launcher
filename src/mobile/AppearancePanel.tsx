import { holidayGarlandEnabled, setHolidayGarlandEnabled } from '../../web/assets/holiday-garland.mjs';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { Check, Moon, Sun } from 'lucide-react';
import { STYLES, styleFx } from '../shared/styles';
import { DEFAULT_APPEARANCE, type MobileAppearance as Preference } from '../shared/mobileAppearance';
import { loadMobileAppearance, saveMobileAppearance } from './appearance';
import { LauncherIconPicker } from './LauncherIconPicker';
import { StyleFx } from '../renderer/components/StyleFx';
import { useBubbleOverride, useEffectsMotionAllowed, useFxSpeed } from '../renderer/bubblePreference';
import { EffectSpeedSlider } from '../renderer/components/EffectSpeedSlider';
import { BubbleHint } from '../renderer/components/BubbleHint';

const AppearanceContext = createContext<Preference & { update(patch: Partial<Preference>): void }>({
  ...DEFAULT_APPEARANCE, update: () => undefined,
});

export function MobileAppearanceProvider({ children }: { children: ReactNode }): JSX.Element {
  const [prefs, setPrefs] = useState(loadMobileAppearance);
  useEffect(() => { saveMobileAppearance(prefs); }, [prefs]);
  const [bubbleOverlay] = useBubbleOverride();
  const fx = bubbleOverlay ? 'bubbles' : styleFx(prefs.style);
  const [effectSpeed] = useFxSpeed(prefs.style);
  return (
    <AppearanceContext.Provider value={{ ...prefs, update: patch => setPrefs(prev => ({ ...prev, ...patch })) }}>
      {children}
      {prefs.motion && fx && <StyleFx kind={fx} speed={effectSpeed} />}
    </AppearanceContext.Provider>
  );
}

export function useMobileAppearance(): Preference & { update(patch: Partial<Preference>): void } {
  return useContext(AppearanceContext);
}

export function MobileAppearance(): JSX.Element {
  const prefs = useMobileAppearance();
  const [bubbleOverlay, setBubbleOverlay] = useBubbleOverride();
  const motionAllowed = useEffectsMotionAllowed();
  const hasLive = bubbleOverlay || !!styleFx(prefs.style);
  const [holiday,setHoliday]=useState(holidayGarlandEnabled);
  return (
    <div className="settings-appearance">
      <section className="settings-section" aria-label="Режим">
        <h3>Режим</h3>
        <div className="settings-segment" role="radiogroup" aria-label="Тема приложения">
          {(['dark', 'light'] as const).map(theme => {
            const Icon = theme === 'dark' ? Moon : Sun;
            return <button key={theme} role="radio" type="button" aria-checked={prefs.theme === theme}
              className={prefs.theme === theme ? 'on' : ''} onClick={() => prefs.update({ theme })}>
              <Icon size={17} strokeWidth={1.8} aria-hidden="true" /> {theme === 'dark' ? 'Тёмная' : 'Светлая'}
            </button>;
          })}
        </div>
      </section>
      <section className="settings-section" aria-label="Стиль">
        <h3>Стиль</h3>
        <div className="settings-style-grid" role="radiogroup" aria-label="Стиль оформления">
          {STYLES.map(style => (
            <button key={style.id} role="radio" type="button" aria-checked={prefs.style === style.id}
              className={prefs.style === style.id ? 'on' : ''} onClick={() => prefs.update({ style: style.id })}>
              <span className="settings-style-swatch" data-theme-preview={style.id} aria-hidden="true">
                {prefs.style === style.id && <Check size={14} strokeWidth={2.5} />}
              </span>
              <span>{style.label}{style.fx && <small className="theme-live-badge">Live</small>}</span>
            </button>
          ))}
        </div>
      </section>
      {prefs.style === 'classic' && <section className="settings-section" aria-label="Акцент">
        <h3>Акцент</h3>
        <div className="settings-segment settings-accents" role="radiogroup" aria-label="Акцент">
          {(['green', 'amber', 'blue'] as const).map(accent => <button key={accent} role="radio" type="button" aria-checked={prefs.accent === accent}
            className={prefs.accent === accent ? 'on' : ''} onClick={() => prefs.update({ accent })}><i className={`accent-swatch ${accent}`} aria-hidden="true" />
            {accent === 'green' ? 'Зелёный' : accent === 'amber' ? 'Янтарный' : 'Синий'}
          </button>)}
        </div>
      </section>}
      <LauncherIconPicker />
      <section className="settings-section" aria-label="Движение">
        <h3>Фон и движение</h3>
        <div className="settings-list">
          <label className="settings-row settings-motion">
            <span className="settings-row-text"><b>Рисованный фон</b><small>Пейзаж выбранного стиля</small></span>
            <input type="checkbox" role="switch" checked={prefs.scene} onChange={e => prefs.update({ scene: e.target.checked })} />
          </label>
          <label className="settings-row settings-motion">
            <span className="settings-row-text"><b>Живой фон</b><small>{!motionAllowed ? 'Отключён системным уменьшением движения' : hasLive ? 'Эффекты выбранного стиля' : 'Этот стиль статичный. Пузыри можно включить ниже.'}</small></span>
            <input type="checkbox" role="switch" checked={prefs.motion && hasLive && motionAllowed} disabled={!hasLive || !motionAllowed} onChange={e => prefs.update({ motion: e.target.checked })} />
          </label>
          <label className="settings-row settings-motion">
            <span className="settings-row-text"><b>Пузыри в других темах</b><small>Вместо обычных частиц, в цветах темы</small></span>
            <input type="checkbox" role="switch" checked={bubbleOverlay} onChange={e => setBubbleOverlay(e.target.checked)} disabled={!motionAllowed} />
          </label>
          <label className="settings-row settings-motion">
            <span className="settings-row-text"><b>Новогодняя гирлянда</b><small>С 1 декабря по 31 января</small></span>
            <input type="checkbox" role="switch" checked={holiday} onChange={e=>{setHoliday(e.target.checked);setHolidayGarlandEnabled(e.target.checked);}}/>
          </label>
        </div>
        <EffectSpeedSlider style={prefs.style} active={prefs.motion && hasLive} />
        <BubbleHint active={prefs.motion && motionAllowed && (bubbleOverlay || styleFx(prefs.style) === 'bubbles')} />
        <p className="settings-note">Эффекты учитывают настройку уменьшения анимации Android.</p>
      </section>
    </div>
  );
}
