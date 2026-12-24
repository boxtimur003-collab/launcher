/** Stable per-instance artwork identifiers. No file paths or URLs accepted. */
export const BUILD_ARTWORK = [
  { id: 'lake', label: 'Горное озеро' }, { id: 'cat', label: 'Сонный котик' },
  { id: 'cosmos', label: 'Космос' }, { id: 'autumn', label: 'Золотая осень' },
  { id: 'winter', label: 'Северное сияние' }, { id: 'forest', label: 'Волшебный лес' },
  { id: 'desert', label: 'Пустыня' }, { id: 'sakura', label: 'Цветущая сакура' },
  { id: 'ocean', label: 'Морское приключение' },
] as const;
export type BuildArtworkId = (typeof BUILD_ARTWORK)[number]['id'];
export function isBuildArtwork(value: unknown): value is BuildArtworkId {
  return typeof value === 'string' && BUILD_ARTWORK.some(({ id }) => id === value);
}
export function normalizeBuildArtwork(value: unknown): BuildArtworkId | null {
  return isBuildArtwork(value) ? value : null;
}
/** Previously a chosen preset covered both surfaces. Preserve that existing choice,
 * while allowing explicit null (loader/custom icon) independently going forward. */
export function readIconArtwork(icon: unknown, previousCover: unknown): BuildArtworkId | null {
  return normalizeBuildArtwork(icon === undefined ? previousCover : icon);
}
