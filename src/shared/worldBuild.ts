import { parseBuildManifest, MAX_BUILD_MANIFEST, type BuildManifest } from './buildManifest';
import type { PlayInfo } from './activity';

/** Manifest is tied to the exact currently-advertised world/server; stale copies do not auto-launch. */
export function worldKey(p: PlayInfo): string {
  return JSON.stringify([
    p.mc ?? '',
    p.loader ?? 'vanilla',
    p.lv ?? '',
    p.where ?? '',
    p.world ?? '',
    p.server ?? '',
    p.lan ?? '',
  ]);
}

export function encodeWorldBuild(manifest: BuildManifest, p: PlayInfo): string {
  // Joining does not copy user preferences. The explicit share-in-chat flow offers that separately.
  return JSON.stringify({ key: worldKey(p), manifest: { ...manifest, options: {} } });
}

export function readWorldBuild(raw: unknown, p: PlayInfo): BuildManifest | null {
  if (typeof raw !== 'string' || raw.length > MAX_BUILD_MANIFEST + 1000) return null;
  try {
    const data = JSON.parse(raw);
    if (data.key !== worldKey(p)) return null;
    const m = parseBuildManifest(data.manifest);
    if (
      !m ||
      m.mcVersion !== p.mc ||
      m.loader !== (p.loader ?? 'vanilla') ||
      (m.loaderVersion ?? '') !== (p.lv ?? '')
    )
      return null;
    return m;
  } catch {
    return null;
  }
}

/** An exact local match has all the same non-managed artifacts and nothing extra. */
export function sameWorldBuild(a: BuildManifest, b: BuildManifest): boolean {
  if (
    a.unavailable.length ||
    b.unavailable.length ||
    a.mcVersion !== b.mcVersion ||
    a.loader !== b.loader ||
    a.loaderVersion !== b.loaderVersion ||
    a.files.length !== b.files.length
  )
    return false;
  const keys = (m: BuildManifest) =>
    m.files
      .map((f) => `${f.folder}/${f.filename}:${f.sha512}`)
      .sort()
      .join('\n');
  return keys(a) === keys(b);
}
