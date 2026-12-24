import type { Instance } from '../shared/types';
import { normalizeBuildArtwork, normalizeBuildIcon, type BuildArtworkId, type BuildIconId } from '../shared/buildArtwork';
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
export function buildCover(instance: Pick<Instance, 'artwork'>): string | null {
  return artworkImage(instance.artwork);
}

import geode from './assets/build-icons/geode.webp';
import island from './assets/build-icons/island.webp';
import fox from './assets/build-icons/fox.webp';
import lantern from './assets/build-icons/lantern.webp';
import dragonEgg from './assets/build-icons/dragon-egg.webp';
import mushroomHouse from './assets/build-icons/mushroom-house.webp';
import snowCabin from './assets/build-icons/snow-cabin.webp';
import cherryBonsai from './assets/build-icons/cherry-bonsai.webp';
import portal from './assets/build-icons/portal.webp';
export const iconImages: Record<BuildIconId, string> = {
  ...artworkImages, geode, island, fox, lantern, 'dragon-egg': dragonEgg,
  'mushroom-house': mushroomHouse, 'snow-cabin': snowCabin, 'cherry-bonsai': cherryBonsai, portal,
};
export function iconArtworkImage(id: unknown): string | null {
  const valid = normalizeBuildIcon(id);
  return valid ? iconImages[valid] : null;
}
