import iconApp from './assets/icon-app.png';
import iconImport from './assets/icon-import-prism.png';
import iconPlay from './assets/icon-play.png';
import iconSettings from './assets/icon-settings.png';
import iconDownload from './assets/icon-download.png';
import iconModrinth from './assets/icon-modrinth.png';
import iconVanilla from './assets/icon-vanilla.png';
import iconForge from './assets/icon-forge.png';
import iconFabric from './assets/icon-fabric.png';
import splash from './assets/splash.png';
import news1 from './assets/news-1.jpg';
import news2 from './assets/news-2.jpg';
import launcherLandscape from './assets/launcher-landscape.webp';
import buildLandscape from './assets/build-landscape.webp';
import type { Loader } from '../shared/types';

export const assets = {
  iconApp,
  iconImport,
  iconPlay,
  iconSettings,
  iconDownload,
  iconModrinth,
  splash,
  news1,
  news2,
  launcherLandscape,
  buildLandscape,
};

/** Иконки типов инстансов. Для Quilt/NeoForge — пока ближайшие по смыслу. */
export const loaderIcon: Record<Loader, string> = {
  vanilla: iconVanilla,
  fabric: iconFabric,
  forge: iconForge,
  quilt: iconFabric,
  neoforge: iconForge,
};
