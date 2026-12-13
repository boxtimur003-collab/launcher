import pkg from '../../package.json';

/** Подставляются при сборке (scripts/build-info.mjs). */
declare const __BUILD_REPO__: string;
declare const __BUILD_SHA__: string;

export const APP_NAME = 'TimorLauncher';
export const APP_VERSION: string = pkg.version;
export const BUILD_REPO = typeof __BUILD_REPO__ === 'string' ? __BUILD_REPO__ : '';
export const BUILD_SHA = typeof __BUILD_SHA__ === 'string' ? __BUILD_SHA__ : '';

export const REPO_URL = BUILD_REPO ? `https://github.com/${BUILD_REPO}` : '';
export const SUPPORT_URL = REPO_URL && `${REPO_URL}/issues`;
export const NEWS_URL = REPO_URL && `${REPO_URL}/releases`;
export const MODRINTH_URL = 'https://modrinth.com/mods';
/** Впишите приглашение в Discord, чтобы появилась кнопка. */
export const DISCORD_URL: string = '';
