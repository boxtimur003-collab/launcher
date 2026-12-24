import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import {
  BUILD_FOLDERS, MAX_BUILD_FILES, isBuildFilename, parseBuildManifest, safeBuildOption, sanitizeBuildText,
  type BuildManifest, type BuildArtifact,
} from '../shared/buildManifest';
import type { Instance } from '../shared/types';

interface ProviderFile {
  url: string;
  filename: string;
  size: number;
  hashes: { sha1?: string; sha512?: string };
}
interface ProviderVersion { id: string; project_id: string; files: ProviderFile[] }
export type BuildLookup = (hashes: string[]) => Promise<Record<string, ProviderVersion>>;

export async function buildHashes(file: string): Promise<{ sha1: string; sha512: string }> {
  const sha1 = createHash('sha1');
  const sha512 = createHash('sha512');
  for await (const chunk of fs.createReadStream(file)) { sha1.update(chunk); sha512.update(chunk); }
  return { sha1: sha1.digest('hex'), sha512: sha512.digest('hex') };
}

export function verifiedProviderUrl(file: ProviderFile): string | null {
  try {
    const u = new URL(file.url);
    return u.protocol === 'https:' && u.hostname === 'cdn.modrinth.com' && !u.port &&
      !u.username && !u.password && !u.search && !u.hash ? u.href : null;
  } catch { return null; }
}

async function lookupAll(hashes: string[], fetch: BuildLookup): Promise<Record<string, ProviderVersion>> {
  const out: Record<string, ProviderVersion> = Object.create(null);
  const unique = [...new Set(hashes)];
  for (let i = 0; i < unique.length; i += 50) Object.assign(out, await fetch(unique.slice(i, i + 50)));
  return out;
}

export function readBuildOptions(dir: string): Record<string, string> {
  const file = path.join(dir, 'options.txt');
  try {
    const stat = fs.lstatSync(file);
    if (!stat.isFile() || stat.size > 256_000) return {};
    return Object.fromEntries(fs.readFileSync(file, 'utf8').split(/\r?\n/).flatMap((line): [string,string][] => {
      const i = line.indexOf(':');
      const k = line.slice(0, i);
      const v = line.slice(i + 1);
      return i > 0 && safeBuildOption(k, v) ? [[k,v]] : [];
    }));
  } catch { return {}; }
}

export async function describeBuild(inst: Instance, dir: string, fetch: BuildLookup): Promise<BuildManifest> {
  const candidates: (Omit<BuildArtifact,'projectId'|'versionId'>)[] = [];
  const unavailable: string[] = [];
  const managed: string[] = [];
  for (const folder of BUILD_FOLDERS) {
    const home = path.join(dir, folder);
    if (!fs.existsSync(home)) continue;
    if (!fs.lstatSync(home).isDirectory()) throw new Error(`Папка ${folder} недоступна.`);
    for (const entry of fs.readdirSync(home, { withFileTypes: true })) {
      const name = entry.name;
      if (name.startsWith('.') || /\.(disabled|timor-off)$/i.test(name)) continue;
      if (folder === 'mods' && /^timor-(call|fabric-api)-[\w.-]+\.jar$/i.test(name) && entry.isFile()) {
        managed.push(name);
      } else if (entry.isFile() && isBuildFilename(name, folder)) {
        const file = path.join(home, name);
        const size = fs.statSync(file).size;
        if (size > 0 && size <= 2 * 1024 ** 3) candidates.push({ folder, filename: name, size, ...(await buildHashes(file)) });
        else unavailable.push(`${folder}/${name}`.slice(0,220));
      } else unavailable.push(sanitizeBuildText(`${folder}/${name}`,'_').slice(0,220));
      if (candidates.length + managed.length + unavailable.length > MAX_BUILD_FILES) throw new Error('В сборке слишком много файлов для карточки чата.');
    }
  }
  const found = await lookupAll(candidates.map(f => f.sha1), fetch);
  const files: BuildArtifact[] = [];
  for (const c of candidates) {
    const v = found[c.sha1];
    const f = v?.files?.find(f => f.hashes?.sha1 === c.sha1 && f.hashes.sha512 === c.sha512 && f.size === c.size && verifiedProviderUrl(f));
    if (f && v?.id && v.project_id) files.push({ ...c, projectId: v.project_id, versionId: v.id });
    else unavailable.push(`${c.folder}/${c.filename}`);
  }
  const manifest = parseBuildManifest({
    schema: 1, name: sanitizeBuildText(inst.name,' ').slice(0,80),
    mcVersion: inst.mcVersion, loader: inst.loader, loaderVersion: inst.loaderVersion,
    files, unavailable, managed, options: readBuildOptions(dir),
  });
  if (!manifest) throw new Error('Не удалось создать безопасную карточку сборки.');
  return manifest;
}

/** Lookup is independent of the sender: chat never specifies any download URL. */
export async function resolveBuild(raw: unknown, fetch: BuildLookup, allowVerifiedLocal = false): Promise<{ manifest: BuildManifest; files: { artifact: BuildArtifact; url: string }[] }> {
  const manifest = parseBuildManifest(raw);
  if (!manifest) throw new Error('Некорректная карточка сборки.');
  if (manifest.unavailable.length && !allowVerifiedLocal) throw new Error('Точная сборка недоступна: часть файлов не найдена на Modrinth. Попросите файл .mrpack.');
  const found = await lookupAll(manifest.files.map(f => f.sha1), fetch);
  const files = manifest.files.map(artifact => {
    const v = found[artifact.sha1];
    const f = v?.files?.find(f => f.size === artifact.size && f.hashes?.sha1 === artifact.sha1 && f.hashes.sha512 === artifact.sha512);
    const url = f && verifiedProviderUrl(f);
    if (!url || v?.id !== artifact.versionId || v.project_id !== artifact.projectId)
      throw new Error(`Точный файл «${artifact.filename}» больше недоступен или изменён.`);
    return { artifact, url };
  });
  return { manifest, files };
}
