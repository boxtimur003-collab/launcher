import { assets } from './assets';
import type { Instance } from '../shared/types';
import { normalizeBuildArtwork, type BuildArtworkId } from '../shared/buildArtwork';
import lake from './assets/build-art/lake.webp';
import cat from './assets/build-art/cat.webp';
import cosmos from './assets/build-art/cosmos.webp';
import autumn from './assets/build-art/autumn.webp';
import winter from './assets/build-art/winter.webp';
import forest from './assets/build-art/forest.webp';
import desert from './assets/build-art/desert.webp';
import sakura from './assets/build-art/sakura.webp';
import ocean from './assets/build-art/ocean.webp';
export const artworkImages: Record<BuildArtworkId, string> = { lake, cat, cosmos, autumn, winter, forest, desert, sakura, ocean };
export function artworkImage(id: unknown): string | null {
  const valid = normalizeBuildArtwork(id);
  return valid ? artworkImages[valid] : null;
}
export function buildCover(instance: Pick<Instance, 'artwork'>): string {
  return artworkImage(instance.artwork) ?? assets.buildLandscape;
}
