let offset: number | null = null;
export function updatePresenceOffset(value: unknown): void {
  if (typeof value === 'number' && Number.isFinite(value)) offset = value;
}
export function presenceNow(): number { return Date.now() + (offset ?? 0); }
export function serverSessionStart(local: number | undefined): number | undefined {
  if (offset === null || typeof local !== 'number' || !Number.isFinite(local)) return undefined;
  return Math.round(local + offset);
}
