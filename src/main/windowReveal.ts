/** The explicit open action restores a minimized window before showing/activating it.
 * A background ring is a separate, non-activating action and must not use this. */
interface RevealWindow {
  isDestroyed(): boolean;
  isMinimized(): boolean;
  restore(): void;
  isVisible(): boolean;
  show(): void;
  focus(): void;
}
export function revealWindow(w: RevealWindow | null): void {
  if (!w || w.isDestroyed()) return;
  if (w.isMinimized()) w.restore();
  if (w.isDestroyed()) return;
  if (!w.isVisible()) w.show();
  if (!w.isDestroyed()) w.focus();
}
