/** Decorative work only. Never throttle communication, downloads, game bridge, or calls. */
export function ambientBudget(cores: number, memoryGiB: unknown, dpr: number, width: number, height: number) {
  const constrained = (Number.isFinite(cores) && cores > 0 && cores <= 4)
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
