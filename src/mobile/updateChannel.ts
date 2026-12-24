import { isNewer } from './version';

export interface AndroidRelease {
  tag_name: string;
  draft?: boolean;
  prerelease?: boolean;
  assets: { name: string; browser_download_url: string }[];
}
export interface AndroidUpdate { version: string; url: string }
const versionPattern = /^\d+\.\d+\.\d+$/;

/** Never allow the separate signing/package channel into the legacy updater (or vice versa). */
export function selectAndroidUpdate(
  releases: AndroidRelease[], installed: string, repo: string, next: boolean,
): AndroidUpdate | null {
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo) || !versionPattern.test(installed)) return null;
  let best: AndroidUpdate | null = null;
  for (const release of releases) {
    if (!release || release.draft || (next ? release.prerelease !== true : release.prerelease === true) || typeof release.tag_name !== 'string' || !Array.isArray(release.assets)) continue;
    const tag = release.tag_name;
    const prefix = next ? 'android-next-v' : 'v';
    if (!tag.startsWith(prefix)) continue;
    const version = tag.slice(prefix.length);
    if (!versionPattern.test(version) || !isNewer(version, installed) || (best && !isNewer(version, best.version))) continue;
    const names = next ? [`TimorLauncher-AndroidNext-${version}.apk`] : [`TimorLauncher-${version}.apk`, `TimurCalls-${version}.apk`];
    const asset = release.assets.find(a => names.includes(a?.name) &&
      a.browser_download_url === `https://github.com/${repo}/releases/download/${tag}/${a.name}`);
    if (asset) best = { version, url: asset.browser_download_url };
  }
  return best;
}
