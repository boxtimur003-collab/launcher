/** Pure wallpaper selection. Missing opt-in or a disabled static scene never selects the new art. */
export type LandscapeMode = 'off' | 'still' | 'moving';
export function landscapeMode(enabled: boolean, scene: boolean, constrained: boolean,
  motion: boolean, foreground: boolean, chatOpen: boolean): LandscapeMode {
  if (!enabled || !scene) return 'off';
  return !constrained && motion && foreground && !chatOpen ? 'moving' : 'still';
}
