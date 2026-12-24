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
/** Independent square illustrations; legacy IDs remain readable and selectable. */
export const BUILD_ICONS = [
  { id: 'geode', label: 'Аметистовая жеода' }, { id: 'island', label: 'Парящий остров' },
  { id: 'fox', label: 'Сонная лиса' }, { id: 'lantern', label: 'Тёплый фонарь' },
  { id: 'dragon-egg', label: 'Яйцо дракона' }, { id: 'mushroom-house', label: 'Грибной домик' },
  { id: 'snow-cabin', label: 'Зимняя избушка' }, { id: 'cherry-bonsai', label: 'Розовый бонсай' },
  { id: 'portal', label: 'Магический портал' },
] as const;
export type BuildIconId = BuildArtworkId | (typeof BUILD_ICONS)[number]['id'];
export function isBuildIcon(value: unknown): value is BuildIconId {
  return isBuildArtwork(value) || (typeof value === 'string' && BUILD_ICONS.some(({ id }) => id === value));
}
export function normalizeBuildIcon(value: unknown): BuildIconId | null {
  return isBuildIcon(value) ? value : null;
}
/** Previously a chosen preset covered both surfaces. Preserve that existing choice,
 * while allowing explicit null (loader/custom icon) independently going forward. */
export function readIconArtwork(icon: unknown, previousCover: unknown): BuildIconId | null {
  return icon === undefined ? normalizeBuildArtwork(previousCover) : normalizeBuildIcon(icon);
}
