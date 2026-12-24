/** Shared bounded, single-flight update metadata checks. No simulated progress. */
export class UpdateCheckTimeout extends Error {
  constructor() { super('Update metadata request timed out'); this.name = 'UpdateCheckTimeout'; }
}

export function singleFlight<T>(work: () => Promise<T>): () => Promise<T> {
  let pending: Promise<T> | undefined;
  return () => {
    if (!pending) pending = Promise.resolve().then(work).finally(() => { pending = undefined; });
    return pending;
  };
}

export async function boundedUpdateCheck<T>(work: Promise<T>, ms = 25_000, abort?: () => void): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      work,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => { reject(new UpdateCheckTimeout()); abort?.(); }, ms);
      }),
    ]);
  } finally { if (timer !== undefined) clearTimeout(timer); }
}

export function updateCheckMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error ?? '');
  if (error instanceof UpdateCheckTimeout || /timed?\s*out|timeout|AbortError/i.test(message))
    return 'Сервер обновлений не ответил вовремя. Проверьте сеть и повторите.';
  if (/\b429\b|rate limit/i.test(message))
    return 'GitHub временно ограничил запросы. Повторите проверку позже.';
  if (/\b403\b|forbidden/i.test(message))
    return 'GitHub отклонил запрос обновления. Проверьте доступ к GitHub и повторите.';
  if (/\b404\b|not found/i.test(message))
    return 'Файлы обновления пока недоступны на GitHub. Повторите позже.';
  return 'Не удалось проверить обновления. Проверьте интернет и повторите.';
}

/** Bound both fetch and JSON parsing, and abort the actual metadata request on timeout. */
export function fetchUpdateJson(fetcher: (url: string, init: {signal: AbortSignal; headers: Record<string,string>}) => Promise<Response>, url: string, ms = 12_000): Promise<unknown> {
  const abort = new AbortController();
  const work = (async () => {
    const response = await fetcher(url, { signal: abort.signal, headers: { 'Cache-Control': 'no-cache' } });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return response.json();
  })();
  return boundedUpdateCheck(work, ms, () => abort.abort());
}

export interface StableWindowsRelease {
  tag_name?: unknown;
  prerelease?: unknown;
  draft?: unknown;
  assets?: unknown;
}
const versionPattern = /^\d+\.\d+\.\d+$/;
function compareVersions(a: string, b: string): number {
  const left = a.split('.').map(Number), right = b.split('.').map(Number);
  for (let i=0;i<3;i++) if (left[i] !== right[i]) return left[i]! - right[i]!;
  return 0;
}

/** Reject prereleases, other channels and malformed metadata; no APK can become a Windows update. */
export function portableWindowsVersion(raw: unknown, installed: string, repo: string): string | null {
  const release = raw as StableWindowsRelease | null;
  const tag = release?.tag_name;
  if (!release || typeof tag !== 'string' || !tag.startsWith('v') || release.prerelease !== false ||
      release.draft !== false || !Array.isArray(release.assets) || !versionPattern.test(installed) ||
      !versionPattern.test(tag.slice(1))) throw new Error('Invalid Windows release metadata');
  const version = tag.slice(1);
  const filename = `TimorLauncher-${version}-portable.exe`;
  if (!release.assets.some((a: {name?:unknown;browser_download_url?:unknown} | null) =>
      a?.name === filename && a.browser_download_url === `https://github.com/${repo}/releases/download/${tag}/${filename}`))
    throw new Error('Windows portable release asset missing');
  return compareVersions(version, installed) > 0 ? version : null;
}

type InstalledResult = {isUpdateAvailable: boolean; updateInfo: {version: string}} | null;
export function installedWindowsVersion(result: InstalledResult, installed: string): string | null {
  const version = result?.updateInfo?.version;
  if (!result || typeof result.isUpdateAvailable !== 'boolean' || typeof version !== 'string' ||
      !versionPattern.test(version) || !versionPattern.test(installed)) throw new Error('Invalid updater metadata');
  if (!result.isUpdateAvailable) return null;
  if (compareVersions(version, installed) <= 0) throw new Error('Invalid Windows upgrade version');
  return version;
}
