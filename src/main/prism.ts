import fs from 'node:fs';
import path from 'node:path';
import {
  createInstanceRecord,
  ensureInstalled,
  getInstance,
  instanceDir,
  listInstances,
  saveInstance,
  setInstanceIcon,
  whileFilling,
} from './instances';
import { adoptPlayerData, transferGameData } from './gamedata';
import { offlineUuid } from './offline';
import { isLauncherFile } from './launchers';
import { listLoaderVersions } from './loaders';
import { getSettings } from './store';
import { canonicalGroup, ensureGroups } from './groups';
import { readPrismGroups } from './prismGroups';
import { log } from './logger';
import type { Report } from './download';
import type {
  ExternalCandidate,
  ImportResult,
  Instance,
  Loader,
  PrismCandidate,
  PrismScan,
} from '../shared/types';

const LOADER_UIDS: Record<string, Loader> = {
  'net.fabricmc.fabric-loader': 'fabric',
  'net.minecraftforge': 'forge',
  'org.quiltmc.quilt-loader': 'quilt',
  'net.neoforged': 'neoforge',
};

interface MmcPack {
  components?: { uid?: string; version?: string }[];
}

export function defaultPrismRoot(): string | null {
  const appData = process.env.APPDATA;
  if (!appData) return null;
  const p = path.join(appData, 'PrismLauncher');
  return fs.existsSync(p) ? p : null;
}

function readCfg(file: string): Record<string, string> {
  const out: Record<string, string> = {};
  try {
    for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
      const i = line.indexOf('=');
      if (i > 0) out[line.slice(0, i).trim()] = line.slice(i + 1).trim();
    }
  } catch {
    /* нет cfg — не страшно */
  }
  return out;
}

function gameFolder(instanceFolder: string): string | null {
  for (const name of ['minecraft', '.minecraft']) {
    const p = path.join(instanceFolder, name);
    if (fs.existsSync(p) && fs.statSync(p).isDirectory()) return p;
  }
  return null;
}

function parseInstance(folder: string): PrismCandidate {
  const dirName = path.basename(folder);
  const cfg = readCfg(path.join(folder, 'instance.cfg'));
  const base: PrismCandidate = {
    folder,
    dirName,
    name: cfg['name'] || dirName,
    mcVersion: null,
    loader: 'vanilla',
    loaderVersion: null,
    group: null,
    error: null,
  };
  const packFile = path.join(folder, 'mmc-pack.json');
  if (!fs.existsSync(packFile)) return { ...base, error: 'Нет файла mmc-pack.json' };
  let pack: MmcPack;
  try {
    pack = JSON.parse(fs.readFileSync(packFile, 'utf8')) as MmcPack;
  } catch {
    return { ...base, error: 'mmc-pack.json повреждён (не читается как JSON)' };
  }
  if (!pack || !Array.isArray(pack.components)) {
    return { ...base, error: 'В mmc-pack.json нет списка components' };
  }
  const mc = pack.components.find((c) => c.uid === 'net.minecraft');
  if (!mc?.version) return { ...base, error: 'В mmc-pack.json не указана версия Minecraft' };
  base.mcVersion = mc.version;
  for (const c of pack.components) {
    const loader = c.uid ? LOADER_UIDS[c.uid] : undefined;
    if (loader && c.version) {
      base.loader = loader;
      base.loaderVersion = c.version;
      break;
    }
  }
  return base;
}

function scanInstancesDir(instancesDir: string): PrismCandidate[] {
  const out: PrismCandidate[] = [];
  const groups = readPrismGroups(instancesDir, (m) => log.warn(m));
  let entries: fs.Dirent[] = [];
  try {
    entries = fs.readdirSync(instancesDir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const e of entries) {
    if (!e.isDirectory() || e.name.startsWith('_') || e.name.startsWith('.')) continue;
    const folder = path.join(instancesDir, e.name);
    if (
      !fs.existsSync(path.join(folder, 'mmc-pack.json')) &&
      !fs.existsSync(path.join(folder, 'instance.cfg'))
    ) {
      continue;
    }
    const cand = parseInstance(folder);
    cand.group = groups.byInstance.get(e.name) ?? null;
    out.push(cand);
  }
  return out;
}

function usedGroups(instancesDir: string, list: PrismCandidate[]): string[] {
  const { order } = readPrismGroups(instancesDir);
  return order.filter((g) => list.some((c) => c.group === g));
}

/** Принимает корень Prism, папку instances или папку одного инстанса. */
export function scanPrism(root: string): PrismScan | null {
  if (!fs.existsSync(root)) return null;
  if (fs.existsSync(path.join(root, 'mmc-pack.json'))) {
    const instancesDir = path.dirname(root);
    const cand = parseInstance(root);
    cand.group = readPrismGroups(instancesDir).byInstance.get(path.basename(root)) ?? null;
    return { root, instancesDir, instances: [cand], groups: usedGroups(instancesDir, [cand]) };
  }
  const nested = path.join(root, 'instances');
  const instancesDir = fs.existsSync(nested) ? nested : root;
  const instances = scanInstancesDir(instancesDir);
  if (instances.length === 0) return null;
  return { root, instancesDir, instances, groups: usedGroups(instancesDir, instances) };
}

export function detectPrism(): PrismScan | null {
  const root = defaultPrismRoot();
  if (!root) return null;
  // папку инстансов в Prism можно перенести — тогда путь записан в prismlauncher.cfg
  const custom = readCfg(path.join(root, 'prismlauncher.cfg'))['InstanceDir'];
  if (custom) {
    const dir = path.resolve(root, custom);
    if (dir !== path.join(root, 'instances') && fs.existsSync(dir)) return scanPrism(dir);
  }
  return scanPrism(root);
}

function iniValue(v: string | undefined): string {
  if (!v) return '';
  const quoted = v.length > 1 && v.startsWith('"') && v.endsWith('"');
  return quoted ? v.slice(1, -1).replace(/\\(["\\])/g, '$1') : v;
}

/** Уже перенесённый инстанс (в том числе версией лаунчера без sourceDir). */
function findImported(cand: PrismCandidate): Instance | null {
  const all = listInstances().filter((i) => i.source === 'prism');
  return (
    all.find((i) => i.sourceDir === cand.folder) ??
    all.find((i) => !i.sourceDir && i.name === cand.name && i.mcVersion === cand.mcVersion) ??
    null
  );
}

/** Иконка, время игры и Java-аргументы из настроек инстанса Prism. */
function applyPrismExtras(inst: Instance, cand: PrismCandidate): Instance {
  const cfg = readCfg(path.join(cand.folder, 'instance.cfg'));
  const next: Instance = { ...inst, sourceDir: cand.folder };
  const played = Number(cfg['totalTimePlayed']);
  if (played > (next.playSeconds ?? 0)) next.playSeconds = played;
  const last = Number(cfg['lastLaunchTime']);
  if (last > (next.lastPlayed ?? 0)) next.lastPlayed = last;
  if (cfg['OverrideJavaArgs'] === 'true' && !next.jvmArgs) next.jvmArgs = iniValue(cfg['JvmArgs']);
  saveInstance(next);

  const key = cfg['iconKey'];
  if (key && key === path.basename(key) && !getInstance(next.id).icon) {
    const roots = [path.dirname(path.dirname(cand.folder)), defaultPrismRoot()];
    for (const root of roots) {
      if (!root) continue;
      const file = [key, `${key}.png`, `${key}.jpg`]
        .map((n) => path.join(root, 'icons', n))
        .find((f) => fs.existsSync(f) && fs.statSync(f).isFile());
      if (!file) continue;
      try {
        setInstanceIcon(next.id, file);
        break;
      } catch (e) {
        log.warn(`Иконка ${file} не перенесена: ${(e as Error).message}`);
      }
    }
  }
  return next;
}

/** Переносит (или докопирует) игровые данные из папки инстанса Prism. */
export async function syncFromPrism(
  id: string,
  folder: string,
  onStep: (message: string) => void,
): Promise<{ copied: number; errors: string[] }> {
  const external = getInstance(id).source === 'external';
  const src = external ? folder : gameFolder(folder);
  if (!src || !fs.existsSync(src)) {
    throw new Error('В этой папке нет каталога minecraft — выберите папку инстанса Prism.');
  }
  const stats = await whileFilling(id, () =>
    transferGameData(
      src,
      instanceDir(id),
      (item) => onStep(`копирование ${item}…`),
      external ? (name) => isLauncherFile(path.basename(src), name) : undefined,
    ),
  );
  adoptPlayerData(instanceDir(id), offlineUuid(getSettings().nickname));
  if (external) saveInstance({ ...getInstance(id), sourceDir: folder });
  else applyPrismExtras(getInstance(id), parseInstance(folder));
  return stats;
}

export async function importPrism(
  scan: PrismScan,
  report: (
    name: string,
    key: string,
    message: string,
    percent: number | null,
    status?: 'warning' | 'done' | 'error',
  ) => void,
): Promise<ImportResult> {
  const result: ImportResult = {
    imported: [],
    updated: [],
    groups: [],
    warnings: [],
    failed: [],
  };
  const total = scan.instances.length;

  // Группы Prism переносим в том же порядке; уже существующие просто объединяются по имени.
  result.groups = scan.groups.filter((g) =>
    scan.instances.some((c) => c.group === g && !c.error && c.mcVersion),
  );
  ensureGroups(result.groups);

  for (let i = 0; i < total; i++) {
    const cand = scan.instances[i] as PrismCandidate;
    const key = `import:${cand.dirName}`;
    const step: Report = (message, percent) => {
      const local = percent === null ? null : (i * 100 + percent) / total;
      report(cand.name, key, message, local);
    };

    if (cand.error || !cand.mcVersion) {
      const w = `Инстанс «${cand.name}» пропущен: ${cand.error ?? 'не удалось определить версию'}.`;
      result.warnings.push(w);
      log.warn(w);
      report(cand.name, key, w, null, 'warning');
      continue;
    }

    try {
      const existing = findImported(cand);
      if (existing) {
        const stats = await syncFromPrism(existing.id, cand.folder, (m) => step(m, null));
        result.warnings.push(...stats.errors.map((e) => `«${cand.name}»: ${e}`));
        result.updated.push(cand.name);
        report(cand.name, key, 'Импортирован', 100, 'done');
        continue;
      }

      const cfg = readCfg(path.join(cand.folder, 'instance.cfg'));
      const ram =
        cfg['OverrideMemory'] === 'true' && Number(cfg['MaxMemAlloc']) >= 512
          ? Number(cfg['MaxMemAlloc'])
          : null;
      let inst = createInstanceRecord(
        {
          name: cand.name,
          mcVersion: cand.mcVersion,
          loader: cand.loader,
          loaderVersion: cand.loaderVersion,
        },
        {
          source: 'prism',
          sourceDir: cand.folder,
          ramMb: ram,
          group: cand.group ? canonicalGroup(cand.group) : null,
        },
      );

      // 1. Сначала файлы: они перенесутся, даже если скачивание игры не удастся.
      step('копирование файлов…', 0);
      if (!gameFolder(cand.folder)) {
        const w = `«${cand.name}»: папка minecraft не найдена — файлы не скопированы.`;
        result.warnings.push(w);
        report(cand.name, key, w, null, 'warning');
        inst = applyPrismExtras(inst, cand);
      } else {
        const stats = await syncFromPrism(inst.id, cand.folder, (m) => step(m, 5));
        result.warnings.push(...stats.errors.map((e) => `«${cand.name}»: ${e}`));
        inst = getInstance(inst.id);
      }

      // 2. Minecraft + загрузчик
      step(`скачивание Minecraft ${cand.mcVersion}…`, 10);
      await ensureInstalled(inst, (m, p) => step(m, p === null ? null : 10 + p * 0.9));
      result.imported.push(cand.name);
      report(cand.name, key, 'Импортирован', 100, 'done');
    } catch (e) {
      const msg = (e as Error).message;
      log.error(`Импорт «${cand.name}» не удался`, e);
      result.failed.push({ name: cand.name, error: msg });
      report(cand.name, key, msg, null, 'error');
    }
  }
  return result;
}

/** Импорт сборок TLauncher, RichLauncher и обычных папок .minecraft. */
export async function importExternal(
  items: ExternalCandidate[],
  report: (name: string, key: string, message: string, percent: number | null) => void,
): Promise<ImportResult> {
  const result: ImportResult = {
    imported: [],
    updated: [],
    groups: [],
    warnings: [],
    failed: [],
  };
  for (const item of items) {
    const key = `external:${item.folder}`;
    const step = (m: string, p: number | null = null): void => report(item.name, key, m, p);
    try {
      const existing = listInstances().find((i) => i.sourceDir === item.folder);
      let inst = existing;
      if (!inst) {
        if (!item.mcVersion) throw new Error('Не выбрана версия Minecraft.');
        let loaderVersion = item.loaderVersion;
        if (item.loader !== 'vanilla' && !loaderVersion) {
          loaderVersion = (await listLoaderVersions(item.loader, item.mcVersion))[0] ?? null;
          if (!loaderVersion) {
            throw new Error(`Нет загрузчика ${item.loader} для ${item.mcVersion}.`);
          }
        }
        inst = createInstanceRecord(
          { name: item.name, mcVersion: item.mcVersion, loader: item.loader, loaderVersion },
          { source: 'external', sourceDir: item.folder },
        );
      }
      const stats = await syncFromPrism(inst.id, item.folder, (m) => step(m));
      result.warnings.push(...stats.errors.map((e) => `«${item.name}»: ${e}`));
      if (existing) result.updated.push(item.name);
      else {
        await ensureInstalled(getInstance(inst.id), (m, p) => step(m, p));
        result.imported.push(item.name);
      }
      step('готово', 100);
    } catch (e) {
      const msg = (e as Error).message;
      log.error(`Импорт «${item.name}» не удался`, e);
      result.failed.push({ name: item.name, error: msg });
      step(`ошибка: ${msg}`);
    }
  }
  return result;
}
