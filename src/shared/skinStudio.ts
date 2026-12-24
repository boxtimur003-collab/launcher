const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));
export type LightTemperature = 'warm' | 'neutral' | 'cool';
export interface StudioLighting { intensity: number; direction: number; temperature: LightTemperature }
export const DEFAULT_STUDIO_LIGHTING: Readonly<StudioLighting> = { intensity: 100, direction: 0, temperature: 'neutral' };
type Vec = [number, number, number];
export interface StudioLightRig {
  key: Vec; fill: Vec; rim: Vec; intensity: number; color: Vec;
}
const finite = (value: number, fallback: number): number => Number.isFinite(value) ? value : fallback;
/** Compute lighting vectors and tint once per edit, rather than recalculating angles for each pixel. */
export function prepareStudioLight(lighting: Readonly<StudioLighting> = DEFAULT_STUDIO_LIGHTING): StudioLightRig {
  const angle = clamp(finite(lighting.direction, 0), -180, 180) * Math.PI / 180;
  const cos = Math.cos(angle), sin = Math.sin(angle);
  const rotate = (x: number, y: number, z: number): Vec => [x * cos + z * sin, y, -x * sin + z * cos];
  const color: Vec = lighting.temperature === 'warm' ? [1.035, 1, 0.9] : lighting.temperature === 'cool' ? [0.92, 1, 1.05] : [1, 1, 1];
  return { key: rotate(-0.52, 0.56, 0.64), fill: rotate(0.8, 0.16, 0.58), rim: rotate(0.25, 0.68, -0.69),
    intensity: clamp(finite(lighting.intensity,100),70,135)/100, color };
}
const defaultRig = prepareStudioLight();
const dot = (a: Vec, b: Vec): number => a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
/** The original high-left key, diffuse fill and rear edge light remain the exact neutral default. */
export function studioLight(normal: Vec, rig: StudioLightRig = defaultRig): number {
  const key = Math.max(0, dot(rig.key,normal));
  const fill = Math.max(0, dot(rig.fill,normal));
  const rim = Math.max(0, dot(rig.rim,normal));
  return clamp(0.74 + 0.26 * key + 0.12 * fill + 0.15 * rim, 0.74, 1.08) * rig.intensity;
}
/** Isolated preview calculation: never writes back to imported/exported skin pixels. */
export function litStudioChannel(value: number, light: number, tint: number): number {
  return Math.round(clamp(value * light * tint, 0, 255));
}
