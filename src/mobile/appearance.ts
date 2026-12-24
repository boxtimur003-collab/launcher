import { DEFAULT_APPEARANCE, parseMobileAppearance, type MobileAppearance } from '../shared/mobileAppearance';
export type { MobileAppearance } from '../shared/mobileAppearance';

const STORAGE_KEY = 'timor.mobile.appearance';

export function loadMobileAppearance(): MobileAppearance {
  try {
    return parseMobileAppearance(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null'));
  } catch {
    return { ...DEFAULT_APPEARANCE };
  }
}

export function applyMobileAppearance(value: MobileAppearance): void {
  const appearance = parseMobileAppearance(value);
  document.documentElement.dataset.theme = appearance.theme;
  document.documentElement.dataset.style = appearance.style;
  document.documentElement.dataset.accent = appearance.accent;
  document.documentElement.dataset.scene = appearance.scene ? 'on' : 'off';
  document.documentElement.dataset.holidayMotion = appearance.motion ? 'on' : 'off';
}

export function saveMobileAppearance(appearance: MobileAppearance): void {
  applyMobileAppearance(appearance);
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(appearance));
  } catch {
    // Appearance still works for the current session when persistence is unavailable.
  }
}
