const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));
/** Studio key at left/high, weaker diffuse fill at right and a rear edge light. No texture recoloring. */
export function studioLight(normal: [number, number, number]): number {
  const [x, y, z] = normal;
  const key = Math.max(0, -0.52 * x + 0.56 * y + 0.64 * z);
  const fill = Math.max(0, 0.8 * x + 0.16 * y + 0.58 * z);
  const rim = Math.max(0, 0.25 * x + 0.68 * y - 0.69 * z);
  return clamp(0.74 + 0.26 * key + 0.12 * fill + 0.15 * rim, 0.74, 1.08);
}
