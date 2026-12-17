import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import AdmZip from 'adm-zip';
import { assetsDir, librariesDir, versionsDir } from './paths';
import { downloadFile, fetchJson, pool, scaleReport, type Report } from './download';
import { log } from './logger';
import type { McVersionInfo } from '../shared/types';

const MANIFEST_URL = 'https://piston-meta.mojang.com/mc/game/version_manifest_v2.json';
const RESOURCES_URL = 'https://resources.download.minecraft.net';

interface ManifestEntry {
  id: string;
  type: McVersionInfo['type'];
  url: string;
  sha1: string;
  releaseTime: string;
}
interface Manifest {
  latest: { release: string; snapshot: string };
  versions: ManifestEntry[];
}

export interface Artifact {
  path?: string;
  url?: string;
  sha1?: string;
  size?: number;
}
export interface Rule {
  action: 'allow' | 'disallow';
  os?: { name?: string; arch?: string; version?: string };
  features?: Record<string, boolean>;
}
export interface Library {
  name: string;
  url?: string;
  sha1?: string;
  size?: number;
  rules?: Rule[];
  natives?: Record<string, string>;
  extract?: { exclude?: string[] };
  downloads?: { artifact?: Artifact; classifiers?: Record<string, Artifact> };
}
export type Arg = string | { rules?: Rule[]; value: string | string[] };
export interface VersionJson {
  id: string;
  inheritsFrom?: string;
  jar?: string;
  type?: string;
  mainClass: string;
  minecraftArguments?: string;
  arguments?: { game?: Arg[]; jvm?: Arg[] };
  libraries: Library[];
  assets?: string;
  assetIndex?: { id: string; url: string; sha1: string; size: number; totalSize?: number };
  downloads?: { client?: Artifact };
  javaVersion?: { component?: string; majorVersion: number };
  logging?: {
    client?: { argument: string; file: { id: string; url: string; sha1: string; size: number } };
  };
}
export interface ResolvedVersion extends VersionJson {
  jarId: string;
}

let manifestCache: { at: number; data: Manifest } | null = null;

export async function getManifest(): Promise<Manifest> {
  if (manifestCache && Date.now() - manifestCache.at < 10 * 60 * 1000) return manifestCache.data;
  const data = await fetchJson<Manifest>(MANIFEST_URL);
  manifestCache = { at: Date.now(), data };
  return data;
}

export async function listVersions(): Promise<McVersionInfo[]> {
  const m = await getManifest();
  return m.versions.map((v) => ({ id: v.id, type: v.type, releaseTime: v.releaseTime }));
}

export function versionJsonPath(id: string): string {
  return path.join(versionsDir, id, `${id}.json`);
}
export function versionJarPath(id: string): string {
  return path.join(versionsDir, id, `${id}.jar`);
}

function readLocal(id: string): VersionJson | null {
  const p = versionJsonPath(id);
  if (!fs.existsSync(p)) return null;
  try {
    return JSON.parse(fs.readFileSync(p, 'utf8')) as VersionJson;
  } catch {
    return null;
  }
}

async function ensureVanillaJson(id: string): Promise<VersionJson> {
  const local = readLocal(id);
  if (local) return local;
  const m = await getManifest();
  const entry = m.versions.find((v) => v.id === id);
  if (!entry) throw new Error(`Версия Minecraft «${id}» не найдена в манифесте Mojang.`);
  await downloadFile(entry.url, versionJsonPath(id), { sha1: entry.sha1 });
  const json = readLocal(id);
  if (!json) throw new Error(`Не удалось прочитать JSON версии ${id}.`);
  return json;
}

function merge(child: VersionJson, parent: ResolvedVersion): ResolvedVersion {
  // загрузчик заменяет библиотеки игры своими версиями; повторы внутри самой игры
  // не трогаем: в 1.14–1.18 вторая запись LWJGL несёт нативные файлы
  const own = new Set(child.libraries.map(libraryKey));
  const libs = [...child.libraries, ...parent.libraries.filter((l) => !own.has(libraryKey(l)))];
  return {
    ...parent,
    ...child,
    id: child.id,
    libraries: libs,
    mainClass: child.mainClass || parent.mainClass,
    minecraftArguments: child.minecraftArguments ?? parent.minecraftArguments,
    arguments:
      child.arguments || parent.arguments
        ? {
            game: [...(parent.arguments?.game ?? []), ...(child.arguments?.game ?? [])],
            jvm: [...(parent.arguments?.jvm ?? []), ...(child.arguments?.jvm ?? [])],
          }
        : undefined,
    assetIndex: child.assetIndex ?? parent.assetIndex,
    assets: child.assets ?? parent.assets,
    downloads: child.downloads ?? parent.downloads,
    javaVersion: child.javaVersion ?? parent.javaVersion,
    logging: child.logging ?? parent.logging,
    jarId: child.jar ?? parent.jarId,
  };
}

export async function loadVersion(id: string): Promise<ResolvedVersion> {
  const json = await ensureVanillaJson(id);
  if (!json.inheritsFrom) return { ...json, jarId: json.jar ?? json.id };
  const parent = await loadVersion(json.inheritsFrom);
  return merge(json, parent);
}

// ---------- rules ----------

function ruleMatches(rule: Rule, features: Record<string, boolean>): boolean {
  if (rule.os) {
    if (rule.os.name && rule.os.name !== 'windows') return false;
    if (rule.os.arch && rule.os.arch !== 'x86_64' && rule.os.arch !== 'amd64') {
      if (rule.os.arch === 'x86' || rule.os.arch === 'arm64') return false;
    }
    if (rule.os.version) {
      try {
        if (!new RegExp(rule.os.version).test(os.release())) return false;
      } catch {
        return false;
      }
    }
  }
  if (rule.features) {
    for (const [k, v] of Object.entries(rule.features)) {
      if ((features[k] ?? false) !== v) return false;
    }
  }
  return true;
}

export function rulesAllow(
  rules: Rule[] | undefined,
  features: Record<string, boolean> = {},
): boolean {
  if (!rules || rules.length === 0) return true;
  let allowed = false;
  for (const r of rules) {
    if (ruleMatches(r, features)) allowed = r.action === 'allow';
  }
  return allowed;
}

// ---------- libraries ----------

export function libraryKey(lib: Library): string {
  const [g, a, , c] = lib.name.split(':');
  return `${g}:${a}:${c ?? ''}`;
}

export function mavenPath(name: string): string {
  const [coords, ext = 'jar'] = name.split('@');
  const [g, a, v, c] = (coords ?? '').split(':');
  if (!g || !a || !v) throw new Error(`Некорректное имя библиотеки: ${name}`);
  const file = `${a}-${v}${c ? '-' + c : ''}.${ext}`;
  return `${g.replace(/\./g, '/')}/${a}/${v}/${file}`;
}

export interface LibFile {
  name: string;
  file: string;
  url: string | null;
  sha1?: string;
  size?: number;
}
export interface NativeFile extends LibFile {
  exclude: string[];
}

export function collectLibraries(v: ResolvedVersion): {
  classpath: LibFile[];
  natives: NativeFile[];
} {
  const classpath: LibFile[] = [];
  const natives: NativeFile[] = [];
  for (const lib of v.libraries) {
    if (!rulesAllow(lib.rules)) continue;
    const art = lib.downloads?.artifact;
    if (lib.natives) {
      const classifier = lib.natives['windows']?.replace('${arch}', '64');
      const nat = classifier ? lib.downloads?.classifiers?.[classifier] : undefined;
      if (nat) {
        const rel = nat.path ?? mavenPath(`${lib.name}:${classifier}`);
        natives.push({
          name: `${lib.name}:${classifier}`,
          file: path.join(librariesDir, rel),
          url: nat.url || null,
          sha1: nat.sha1,
          size: nat.size,
          exclude: lib.extract?.exclude ?? ['META-INF/'],
        });
      }
    }
    if (art) {
      const rel = art.path ?? mavenPath(lib.name);
      classpath.push({
        name: lib.name,
        file: path.join(librariesDir, rel),
        url: art.url || null,
        sha1: art.sha1,
        size: art.size,
      });
    } else if (!lib.natives && !lib.downloads) {
      // Fabric/Quilt-стиль: только name + url (maven)
      const rel = mavenPath(lib.name);
      const base = (lib.url ?? 'https://libraries.minecraft.net/').replace(/\/?$/, '/');
      classpath.push({
        name: lib.name,
        file: path.join(librariesDir, rel),
        url: base + rel,
        sha1: lib.sha1,
        size: lib.size,
      });
    }
  }
  return { classpath, natives };
}

// ---------- install ----------

interface AssetIndex {
  objects: Record<string, { hash: string; size: number }>;
  map_to_resources?: boolean;
  virtual?: boolean;
}

export async function installVersion(id: string, report: Report): Promise<ResolvedVersion> {
  report(`Получение данных версии ${id}…`, 0);
  const v = await loadVersion(id);

  // 1. client.jar
  const client = v.downloads?.client;
  if (client?.url) {
    report('Скачивание client.jar…', 3);
    await downloadFile(client.url, versionJarPath(v.jarId), {
      sha1: client.sha1,
      size: client.size,
    });
  } else if (!fs.existsSync(versionJarPath(v.jarId))) {
    throw new Error(`Для версии ${v.jarId} не найден client.jar.`);
  }

  // 2. libraries
  const { classpath, natives } = collectLibraries(v);
  const libs = [...classpath, ...natives].filter(
    (l, i, a) => a.findIndex((x) => x.file === l.file) === i,
  );
  let done = 0;
  const libReport = scaleReport(report, 5, 35);
  await pool(libs, 8, async (lib) => {
    if (lib.url) {
      await downloadFile(lib.url, lib.file, { sha1: lib.sha1, size: lib.size });
    } else if (!fs.existsSync(lib.file)) {
      throw new Error(`Библиотека ${lib.name} отсутствует и не имеет URL.`);
    }
    done++;
    libReport(`Библиотеки (${done}/${libs.length})…`, (done / libs.length) * 100);
  });

  // 3. logging config
  const logging = v.logging?.client;
  if (logging?.file?.url) {
    await downloadFile(logging.file.url, path.join(assetsDir, 'log_configs', logging.file.id), {
      sha1: logging.file.sha1,
      size: logging.file.size,
    });
  }

  // 4. assets
  if (v.assetIndex) {
    report('Скачивание индекса ассетов…', 36);
    const indexFile = path.join(assetsDir, 'indexes', `${v.assetIndex.id}.json`);
    await downloadFile(v.assetIndex.url, indexFile, {
      sha1: v.assetIndex.sha1,
      size: v.assetIndex.size,
    });
    const index = JSON.parse(fs.readFileSync(indexFile, 'utf8')) as AssetIndex;
    const unique = new Map<string, { hash: string; size: number }>();
    for (const o of Object.values(index.objects)) unique.set(o.hash, o);
    const objs = [...unique.values()];
    let adone = 0;
    const assetReport = scaleReport(report, 36, 100);
    await pool(objs, 16, async (o) => {
      const sub = o.hash.slice(0, 2);
      await downloadFile(
        `${RESOURCES_URL}/${sub}/${o.hash}`,
        path.join(assetsDir, 'objects', sub, o.hash),
        { sha1: o.hash, size: o.size, trustSize: true },
      );
      adone++;
      if (adone % 25 === 0 || adone === objs.length) {
        assetReport(`Ассеты (${adone}/${objs.length})…`, (adone / objs.length) * 100);
      }
    });
  }
  report('Версия установлена', 100);
  log.info(`Версия ${id} установлена`);
  return v;
}

/** Для старых версий (legacy / pre-1.6) копирует ассеты в нужную структуру. */
export function prepareLegacyAssets(v: ResolvedVersion, gameDir: string): string {
  const base = assetsDir;
  if (!v.assetIndex) return base;
  const indexFile = path.join(assetsDir, 'indexes', `${v.assetIndex.id}.json`);
  if (!fs.existsSync(indexFile)) return base;
  const index = JSON.parse(fs.readFileSync(indexFile, 'utf8')) as AssetIndex;
  if (!index.virtual && !index.map_to_resources) return base;
  const target = index.map_to_resources
    ? path.join(gameDir, 'resources')
    : path.join(assetsDir, 'virtual', v.assetIndex.id);
  for (const [name, o] of Object.entries(index.objects)) {
    const dest = path.join(target, ...name.split('/'));
    if (fs.existsSync(dest)) continue;
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(path.join(assetsDir, 'objects', o.hash.slice(0, 2), o.hash), dest);
  }
  return index.map_to_resources ? base : target;
}

export function prepareNatives(v: ResolvedVersion, versionId: string): string {
  const dir = path.join(versionsDir, versionId, 'natives');
  const marker = path.join(dir, '.extracted');
  const { natives } = collectLibraries(v);
  if (fs.existsSync(marker)) return dir;
  fs.mkdirSync(dir, { recursive: true });
  for (const n of natives) {
    const zip = new AdmZip(n.file);
    for (const entry of zip.getEntries()) {
      if (entry.isDirectory) continue;
      if (n.exclude.some((ex) => entry.entryName.startsWith(ex))) continue;
      const dest = path.join(dir, path.basename(entry.entryName));
      fs.writeFileSync(dest, entry.getData());
    }
  }
  fs.writeFileSync(marker, new Date().toISOString());
  return dir;
}
