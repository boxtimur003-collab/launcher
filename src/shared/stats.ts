/** Счётчики игры: чистые функции, чтобы проверять их тестами. */

export interface UserStat {
  seconds: number;
  name: string;
  last: number;
}

export function sumSeconds(users: Record<string, Partial<UserStat>>): number {
  let t = 0;
  for (const u of Object.values(users)) {
    const s = Number(u?.seconds);
    if (Number.isFinite(s) && s > 0) t += s;
  }
  return t;
}

/** 5400 → «1,5 ч», 90 → «1 мин», 3 600 000 → «1 000 ч». */
export function formatHours(seconds: number): string {
  if (seconds < 3600) return `${Math.floor(seconds / 60)} мин`;
  const h = seconds / 3600;
  const text =
    h < 100
      ? h.toFixed(1).replace('.', ',').replace(/,0$/, '')
      : Math.round(h).toLocaleString('ru-RU');
  return `${text} ч`;
}

export function formatDuration(ms: number): string {
  const m = Math.max(0, Math.round(ms / 60_000));
  return m < 60 ? `${m} мин` : `${Math.floor(m / 60)} ч ${m % 60} мин`;
}
