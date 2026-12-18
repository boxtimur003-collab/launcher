/** Аватарка 16×16 в виде строки «RRGGBB» на каждый пиксель ('zzzzzz' — прозрачный): мод рисует её квадратиками. */
const cache = new Map<string, string>();
const loading = new Set<string>();

async function rasterize(src: string): Promise<string> {
  const img = new Image();
  img.src = src;
  await img.decode();
  const c = document.createElement('canvas');
  c.width = 16;
  c.height = 16;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(img, 0, 0, 16, 16);
  const d = ctx.getImageData(0, 0, 16, 16).data;
  let out = '';
  for (let i = 0; i < 256; i++) {
    const [r, g, b, a] = [d[i * 4]!, d[i * 4 + 1]!, d[i * 4 + 2]!, d[i * 4 + 3]!];
    out += a < 128 ? 'zzzzzz' : [r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('');
  }
  return out;
}

/** Пока картинка не готова, возвращает '' (в моде будет буква), потом строку. */
export function pixelsOf(src: string): string {
  const hit = cache.get(src);
  if (hit !== undefined) return hit;
  if (!loading.has(src)) {
    loading.add(src);
    void rasterize(src)
      .catch(() => '')
      .then((v) => cache.set(src, v))
      .finally(() => loading.delete(src));
  }
  return '';
}
