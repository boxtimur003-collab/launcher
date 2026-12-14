/**
 * Поиск сборок других лаунчеров (TLauncher, RichLauncher, обычная .minecraft).
 * Единого формата у них нет, поэтому сборкой считается папка с мирами, модами
 * или списком серверов. Модуль не зависит от Electron — покрыт тестами.
 */
import fs from 'node:fs';
import path from 'node:path';
import type { ExternalCandidate, Loader } from '../shared/types';

const SKIP_WALK = new Set([
  'assets',
  'libraries',
  'runtime',
  'java',
  'jre',
  'natives',
  'bin',
  'saves',
  'mods',
  'config',
  'logs',
  'resourcepacks',
  'shaderpacks',
  'screenshots',
]);

/** Файлы и папки самого лаунчера: в сборку не переносим (среди них есть токены). */
export function isLauncherFile(dirName: string, name: string): boolean {
  return (
    /^(versions|libraries|assets|runtime|home|bin|java|jre|natives|instances|cache)$/i.test(name) ||
    /^(launcher|tlauncher|richlauncher|webcache|usercache)/i.test(name) ||
    /\.(exe|jar)$/i.test(name) ||
    /(account|token|credential)/i.test(name) ||
    name === `${dirName}.json`
  );
}

function entries(dir: string): fs.Dirent[] {
  try {
    return fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return [];
  }
}

function countMods(dir: string): number {
  return entries(path.join(dir, 'mods')).filter((e) => /\.jar$/i.test(e.name)).length;
}

function countWorlds(dir: string): number {
  return entries(path.join(dir, 'saves')).filter((e) =>
    fs.existsSync(path.join(dir, 'saves', e.name, 'level.dat')),
  ).length;
}

interface Detected {
  mcVersion: string | null;
  loader: Loader;
  loaderVersion: string | null;
}

const MC = /(?<![\d.])(1\.\d{1,2}(\.\d{1,2})?|2[6-9]\.\d(\.\d)?)(?![\d.])/;

/** Разбирает version.json в формате Mojang или простой файл настроек сборки. */
function fromJson(file: string): Partial<Detected> {
  try {
    const j = JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, unknown>;
    const out: Partial<Detected> = {};
    const str = (...keys: string[]): string | undefined =>
      keys.map((k) => j[k]).find((v): v is string => typeof v === 'string' && v !== '');

    const libs = Array.isArray(j['libraries']) ? (j['libraries'] as { name?: string }[]) : [];
    const patterns: [Loader, RegExp][] = [
      ['fabric', /^net\.fabricmc:fabric-loader:(.+)$/],
      ['quilt', /^org\.quiltmc:quilt-loader:(.+)$/],
      ['neoforge', /^net\.neoforged:neoforge:([^:]+)/],
      ['forge', /^net\.minecraftforge:(?:forge|fmlloader):[\d.]+-([^:]+)/],
    ];
    for (const lib of libs) {
      for (const [loader, re] of patterns) {
        const m = lib.name?.match(re);
        if (m && !out.loader) {
          out.loader = loader;
          out.loaderVersion = m[1];
        }
      }
    }
    const args = JSON.stringify(j['arguments'] ?? '');
    const neo = args.match(/--fml\.neoForgeVersion","([^"]+)"/);
    if (neo) {
      out.loader = 'neoforge';
      out.loaderVersion = neo[1];
    }

    const declared = str('loader', 'modLoader', 'loaderType')?.toLowerCase();
    if (!out.loader && declared) {
      const found = (['neoforge', 'fabric', 'quilt', 'forge'] as const).find((l) =>
        declared.includes(l),
      );
      if (found) out.loader = found;
    }
    out.loaderVersion ??= str('loaderVersion', 'modLoaderVersion') ?? null;

    const version = str('inheritsFrom', 'gameVersion', 'mcVersion', 'minecraftVersion', 'jar');
    const mc = (version ?? str('id', 'version'))?.match(MC)?.[0];
    if (mc) out.mcVersion = mc;
    return out;
  } catch {
    return {};
  }
}

/** Что запускалось в последний раз — по началу logs/latest.log. */
function fromLog(dir: string): Partial<Detected> {
  try {
    const text = fs.readFileSync(path.join(dir, 'logs', 'latest.log'), 'utf8').slice(0, 60_000);
    const fabric = text.match(/Loading Minecraft (\S+) with (Fabric|Quilt) Loader (\S+)/);
    if (fabric) {
      return {
        mcVersion: fabric[1] ?? null,
        loader: fabric[2] === 'Quilt' ? 'quilt' : 'fabric',
        loaderVersion: fabric[3] ?? null,
      };
    }
    const out: Partial<Detected> = {};
    const mc = text.match(/--fml\.mcVersion, ([\d.]+)/) ?? text.match(/server version ([\d.]+)\s/);
    if (mc?.[1]) out.mcVersion = mc[1];
    const neo = text.match(/--fml\.neoForgeVersion, ([^,\]\s]+)/);
    const forge = text.match(/--fml\.forgeVersion, ([^,\]\s]+)/);
    if (neo?.[1]) Object.assign(out, { loader: 'neoforge', loaderVersion: neo[1] });
    else if (forge?.[1]) Object.assign(out, { loader: 'forge', loaderVersion: forge[1] });
    return out;
  } catch {
    return {};
  }
}

export function detectVersion(dir: string): Detected {
  const name = path.basename(dir);
  const found: Partial<Detected>[] = [];
  for (const f of [`${name}.json`, 'instance.json', 'profile.json', 'modpack.json']) {
    for (const base of [dir, path.dirname(dir)]) {
      const file = path.join(base, f);
      if (fs.existsSync(file)) found.push(fromJson(file));
    }
  }
  found.push(fromLog(dir));

  // общая .minecraft: берём самую свежую из установленных версий
  const versions = path.join(dir, 'versions');
  const newest = entries(versions)
    .map((e) => path.join(versions, e.name, `${e.name}.json`))
    .filter((f) => fs.existsSync(f))
    .sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs)[0];
  if (newest) found.push(fromJson(newest));

  const lower = name.toLowerCase();
  found.push({
    mcVersion: name.match(MC)?.[0] ?? null,
    loader: (['neoforge', 'fabric', 'quilt', 'forge'] as const).find((l) => lower.includes(l)),
  });

  const mcVersion = found.find((f) => f.mcVersion)?.mcVersion ?? null;
  const withLoader = found.find((f) => f.loader && (!f.mcVersion || f.mcVersion === mcVersion));
  return {
    mcVersion,
    loader: withLoader?.loader ?? (countMods(dir) > 0 ? 'fabric' : 'vanilla'),
    loaderVersion: withLoader?.loaderVersion ?? null,
  };
}

export function scanLauncher(root: string): ExternalCandidate[] {
  const out: ExternalCandidate[] = [];
  const walk = (dir: string, depth: number): void => {
    const worlds = countWorlds(dir);
    const mods = countMods(dir);
    const servers = fs.existsSync(path.join(dir, 'servers.dat'));
    if (worlds || mods || servers) {
      const base = path.basename(dir);
      out.push({
        folder: dir,
        name: dir === root ? `${base.replace(/^\./, '')} (общая папка)` : base,
        ...detectVersion(dir),
        worlds,
        mods,
        servers,
      });
    }
    if (depth >= 3 || out.length >= 100) return;
    for (const e of entries(dir)) {
      if (e.isDirectory() && !SKIP_WALK.has(e.name.toLowerCase())) {
        walk(path.join(dir, e.name), depth + 1);
      }
    }
  };
  walk(root, 0);
  return out;
}
