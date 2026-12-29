import { SettingSwitch } from '../renderer/components/SettingSwitch';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { Check, Moon, Sun, Image, Sparkles, ChevronDown } from 'lucide-react';
import { STYLES } from '../shared/styles';
import { DEFAULT_APPEARANCE, type MobileAppearance as Preference } from '../shared/mobileAppearance';
import { loadMobileAppearance, saveMobileAppearance } from './appearance';
import { LauncherIconPicker } from './LauncherIconPicker';
import { StyleFx } from '../renderer/components/StyleFx';
import { useFxSpeed,useHasChatFxSurface,useInitializeChatPreferences,useFxEconomy } from '../renderer/bubblePreference';
import { DecorationSettings,useDecorationKind } from '../renderer/components/DecorationSettings';
import { useLandscapeRuntime } from '../renderer/liveLandscape';

const AppearanceContext = createContext<Preference & { update(patch: Partial<Preference>): void }>({
  ...DEFAULT_APPEARANCE, update: () => undefined,
});

export function MobileAppearanceProvider({ children }: { children: ReactNode }): JSX.Element {
  const [prefs, setPrefs] = useState(loadMobileAppearance);
  useEffect(() => { saveMobileAppearance(prefs); }, [prefs]);
  useInitializeChatPreferences(prefs.style);
  const fx = useDecorationKind(prefs.style);
  const [effectSpeed] = useFxSpeed(prefs.style);
  const chatFx=useHasChatFxSurface();
  const [landscapeEconomy] = useFxEconomy();
  const landscapeSelected = useLandscapeRuntime(landscapeEconomy, chatFx);
  return (
    <AppearanceContext.Provider value={{ ...prefs, update: patch => setPrefs(prev => ({ ...prev, ...patch })) }}>
      {children}
      {prefs.motion && fx && !chatFx && !landscapeSelected && <StyleFx kind={fx} speed={effectSpeed} />}
    </AppearanceContext.Provider>
  );
}

export function useMobileAppearance(): Preference & { update(patch: Partial<Preference>): void } {
  return useContext(AppearanceContext);
}

function AppearanceGroup({title,hint,children}:{title:string;hint:string;children:ReactNode}):JSX.Element {
 return <details className="settings-disclosure"><summary><span className="settings-row-text"><b>{title}</b><small>{hint}</small></span><ChevronDown size={18} aria-hidden="true"/></summary><div className="settings-disclosure-body">{children}</div></details>;
}

export function MobileAppearance(): JSX.Element {
  const prefs = useMobileAppearance();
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
      <AppearanceGroup title="Значок и заставка" hint="Домашний экран Android"><LauncherIconPicker /></AppearanceGroup>
      <section className="settings-section" aria-label="Движение">
        <h3>Фон и движение</h3>
        <div className="settings-list">
          <SettingSwitch icon={Image} label="Рисованный фон" hint="Пейзаж выбранного стиля" checked={prefs.scene} onChange={checked=>prefs.update({scene:checked})}/>
          <SettingSwitch icon={Sparkles} label="Анимации эффектов" hint="Выключение не меняет выбранную тему и декор." checked={prefs.motion} onChange={checked=>prefs.update({motion:checked})}/>
        </div>
        <AppearanceGroup title="Фон чата и эффекты" hint="Отдельно от темы приложения"><DecorationSettings style={prefs.style} motion={prefs.motion} nativeSelect/><p className="settings-note">Эффекты учитывают настройку уменьшения анимации Android.</p></AppearanceGroup>
      </section>
    </div>
  );
}
