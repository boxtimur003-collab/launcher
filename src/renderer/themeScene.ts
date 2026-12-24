/** The quiet illustrated wallpaper is a local, independent preference (not animation). */
const SCENE_KEY = 'timor.themeScene';

export function loadThemeScene(): boolean {
  try {
    return localStorage.getItem(SCENE_KEY) !== 'off';
  } catch {
    return true;
  }
}

export function applyThemeScene(enabled: boolean): void {
  document.documentElement.dataset.scene = enabled ? 'on' : 'off';
}

export function saveThemeScene(enabled: boolean): void {
  applyThemeScene(enabled);
  try {
    localStorage.setItem(SCENE_KEY, enabled ? 'on' : 'off');
  } catch {
    // The preference remains active in this session without storage.
  }
}
