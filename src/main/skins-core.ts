/** Чистые функции скинов: без Electron, чтобы их можно было проверять тестами. */

export const NAME_RE = /^[A-Za-z0-9_]{3,16}$/;
const MAX_B64 = 30_000;

const PNG_SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/**
 * Скин из базы может написать кто угодно из вошедших, поэтому игре отдаём только настоящий PNG
 * размером ровно 64×64 или 64×32. Размер читаем из заголовка: «бомба» с огромной картинкой
 * в пару килобайт иначе уронила бы игру всем, кто увидит этого игрока.
 */
export function parseSkinPng(b64: unknown): Buffer | null {
  if (typeof b64 !== 'string' || b64.length < 44 || b64.length > MAX_B64) return null;
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(b64)) return null;
  const buf = Buffer.from(b64, 'base64');
  if (buf.length < 33 || !buf.subarray(0, 8).equals(PNG_SIG)) return null;
  if (buf.readUInt32BE(8) !== 13 || buf.toString('latin1', 12, 16) !== 'IHDR') return null;
  const w = buf.readUInt32BE(16);
  const h = buf.readUInt32BE(20);
  return w === 64 && (h === 64 || h === 32) ? buf : null;
}

/** Плащ: PNG ровно 64×32 (классический размер), до 30 КБ в base64. */
export function parseCapePng(b64: unknown): Buffer | null {
  const buf = parseSkinPng(b64);
  return buf && buf.readUInt32BE(20) === 32 ? buf : null;
}

/**
 * Какой плащ у игрока: у создателя свой, у остальных общий (если задан). Узел `capes` в базе
 * пишет только создатель (правила), поэтому «общий плащ для всех» нельзя подсунуть со стороны.
 */
export function pickCape(
  capes: { all?: { png?: unknown }; owner?: { png?: unknown; nick?: unknown } } | null | undefined,
  name: string,
): Buffer | null {
  const own = capes?.owner;
  if (own && typeof own.nick === 'string' && own.nick.toLowerCase() === name) {
    const png = parseCapePng(own.png);
    if (png) return png;
  }
  return parseCapePng(capes?.all?.png);
}

/** «1.21.4» → [1,21,4]; снапшоты и прочее — null. */
export function parseMc(v: string): number[] | null {
  return /^\d+(\.\d+){1,3}$/.test(v) ? v.split('.').map(Number) : null;
}

function cmpMc(a: number[], b: number[]): number {
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const d = (a[i] ?? 0) - (b[i] ?? 0);
    if (d) return d;
  }
  return 0;
}

/**
 * Ближайшая не новее `mc` версия игры из `have` в том же поколении: 1.21.9 → 1.21.8, 26.4 → 26.3.
 * Через поколение (1.20 → 1.19) не прыгаем: мод там почти наверняка не заработает.
 */
export function nearestLower(mc: string, have: string[]): string | null {
  const target = parseMc(mc);
  if (!target) return null;
  const same = (v: number[]): boolean =>
    v[0] === target[0] && (target[0] !== 1 || v[1] === target[1]);
  let best: { s: string; v: number[] } | null = null;
  for (const s of new Set(have)) {
    const v = parseMc(s);
    if (!v || !same(v) || cmpMc(v, target) > 0) continue;
    if (!best || cmpMc(v, best.v) > 0) best = { s, v };
  }
  return best?.s ?? null;
}
