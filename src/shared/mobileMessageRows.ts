export type AnimationMessage = { id: string; pending?: boolean };
export interface AnimatedMessage<T extends AnimationMessage> { message: T; exiting: boolean }
export const MESSAGE_EXIT_MS = 220;

/** Keep deleted, visible rows in their old relative position until the collapse ends. */
export function reconcileMobileMessages<T extends AnimationMessage>(
  previous: readonly AnimatedMessage<T>[],
  visible: readonly T[],
  all: readonly T[],
  animate: boolean,
): AnimatedMessage<T>[] {
  const next = visible.map(message => ({ message, exiting: false }));
  if (!animate) return next;
  const existing = new Set(all.map(m => m.id));
  const find = (id: string): number => next.findIndex(r => r.message.id === id);
  previous.forEach((row, i) => {
    const id = row.message.id;
    if (existing.has(id) || row.message.pending || find(id) >= 0) return;
    let at = -1;
    for (let j = i + 1; j < previous.length; j++) {
      at = find(previous[j]!.message.id);
      if (at >= 0) break;
    }
    if (at < 0) {
      for (let j = i - 1; j >= 0; j--) {
        const before = find(previous[j]!.message.id);
        if (before >= 0) { at = before + 1; break; }
      }
    }
    next.splice(at < 0 ? 0 : at, 0, { message: row.message, exiting: true });
  });
  return next;
}
