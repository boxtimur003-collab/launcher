/** Decorative work only. Never throttle communication, downloads, game bridge, or calls. */
export function ambientBudget(cores: number, memoryGiB: unknown, dpr: number, width: number, height: number, economy = false) {
  const constrained = economy || (Number.isFinite(cores) && cores > 0 && cores <= 4)
    || (typeof memoryGiB === 'number' && memoryGiB > 0 && memoryGiB <= 4);
  const pixels = constrained ? 800_000 : 1_500_000;
  return {
    constrained,
    // These are budgets, not measured GPU/FPS characteristics.
    dpr: Math.min(constrained ? 1 : 1.25, Math.max(.1, dpr || 1), Math.sqrt(pixels / Math.max(1, width * height))),
    delay: constrained ? 36 : 24,
    density: constrained ? .7 : 1,
  };
}

/** Shared native launcher budget for Windows and Android (including full-window
 * artwork). Keep it independent of the chosen decorative speed or cursor response.
 * A chat-local canvas gets an even smaller backing store. */
export function ambientCanvasBudget(cores: number, memoryGiB: unknown, dpr: number, width: number, height: number, scoped = false, combined = false, economy = false) {
  const hardware = ambientBudget(cores, memoryGiB, dpr, width, height, economy);
  const ratio = scoped ? Math.min(hardware.dpr, Math.sqrt((hardware.constrained ? 500_000 : 900_000) / Math.max(1, width * height))) : hardware.dpr;
  return {
    ...hardware,
    dpr: ratio,
    width: Math.max(1, Math.floor(width * ratio)),
    height: Math.max(1, Math.floor(height * ratio)),
    interval: hardware.constrained ? 42 : 34,
    density: hardware.density * (combined ? .65 : 1),
  };
}

/** Electron keeps document.visibilityState visible with backgroundThrottling:false.
 * Native renderer focus/blur still fires. Never animate decoration over an inactive game. */
type ActivityTarget = {
  addEventListener(type: string, listener: () => void): void;
  removeEventListener(type: string, listener: () => void): void;
};
type ActivityDocument = ActivityTarget & {
  hidden: boolean;
  hasFocus(): boolean;
  documentElement: { dataset: Record<string, string | undefined> };
};
export function mountAmbientActivity(win: ActivityTarget, doc: ActivityDocument): () => void {
  const root = doc.documentElement;
  let disposed = false, generation = 0;
  const sync = () => {
    root.dataset.ambientActive = !doc.hidden && doc.hasFocus() ? 'on' : 'off';
  };
  const refresh = () => {
    const token = ++generation;
    sync();
    // Native focus can settle after the event. Recheck once, never poll.
    queueMicrotask(() => { if (!disposed && token === generation) sync(); });
  };
  const blur = () => { ++generation; root.dataset.ambientActive = 'off'; };
  win.addEventListener('focus', refresh);
  win.addEventListener('blur', blur);
  doc.addEventListener('visibilitychange', refresh);
  refresh();
  return () => {
    disposed = true; ++generation;
    win.removeEventListener('focus', refresh);
    win.removeEventListener('blur', blur);
    doc.removeEventListener('visibilitychange', refresh);
    delete root.dataset.ambientActive;
  };
}
