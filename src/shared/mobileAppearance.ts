import { isStyleName } from './styles';
import type { AccentName, StyleName, ThemeName } from './types';

export interface MobileAppearance {
  theme: ThemeName;
  style: StyleName;
  accent: AccentName;
  motion: boolean;
  scene: boolean;
}

export const DEFAULT_APPEARANCE: MobileAppearance = { theme: 'dark', style: 'classic', accent: 'green', motion: true, scene: true };

export function parseMobileAppearance(value: unknown): MobileAppearance {
  if (!value || typeof value !== 'object') return { ...DEFAULT_APPEARANCE };
  const entry = value as Partial<MobileAppearance>;
  return {
    theme: entry.theme === 'light' ? 'light' : 'dark',
    style: isStyleName(entry.style) ? entry.style : 'classic',
    accent: entry.accent === 'amber' || entry.accent === 'blue' ? entry.accent : 'green',
    motion: entry.motion !== false,
    scene: entry.scene !== false,
  };
}
