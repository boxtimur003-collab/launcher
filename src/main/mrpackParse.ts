import fs from 'node:fs';
import path from 'node:path';
import AdmZip from 'adm-zip';
import type { Loader } from '../shared/types';

/** Спецификация .mrpack разрешает скачивание только с этих хостов. */
export const ALLOWED_HOSTS = [
  'cdn.modrinth.com',
  'github.com',
  'raw.githubusercontent.com',
  'gitlab.com',
];
export const MAX_UNPACKED_BYTES = 4 * 1024 * 1024 * 1024;
export const META_FILE_NAME = 'timor-instance.json';

export interface MrFile {
  path?: string;
  hashes?: { sha1?: string; sha512?: string };
  env?: { client?: string; server?: string };
  downloads?: string[];
  fileSize?: number;
}

export interface MrIndex {
  formatVersion?: number;
  game?: string;
  versionId?: string;
  name?: string;
  summary?: string;
  files?: MrFile[];
  dependencies?: Record<string, string>;
}

const LOADER_KEYS: [string, Loader][] = [
  ['fabric-loader', 'fabric'],
  ['quilt-loader', 'quilt'],
  ['neoforge', 'neoforge'],
  ['forge', 'forge'],
];

export interface OpenedPack {
  zip: AdmZip;
  index: MrIndex;
  mcVersion: string;
  loader: Loader;
  loaderVersion: string | null;
}

export function resolveLoader(deps: Record<string, string>): {
  loader: Loader;
  loaderVersion: string | null;
} {
  for (const [key, loader] of LOADER_KEYS) {
    const v = deps[key];
    if (typeof v === 'string' && v) return { loader, loaderVersion: v };
  }
  const unknown = Object.keys(deps).filter((k) => k !== 'minecraft');
  if (unknown.length > 0) {
    throw new Error(
      `Модпак требует неподдерживаемый загрузчик (${unknown.join(', ')}). ` +
        'Поддерживаются Fabric, Quilt, Forge и NeoForge.',
    );
  }
  return { loader: 'vanilla', loaderVersion: null };
}

export function openMrpack(file: string): OpenedPack {
  if (!/\.mrpack$/i.test(file)) throw new Error('Выберите файл с расширением .mrpack.');
  if (!fs.existsSync(file)) throw new Error('Файл модпака не найден.');
  let zip: AdmZip;
  try {
    zip = new AdmZip(file);
  } catch {
    throw new Error('Не удалось открыть .mrpack: файл повреждён или это не zip-архив.');
  }
  const entry = zip.getEntry('modrinth.index.json');
  if (!entry) throw new Error('В архиве нет modrinth.index.json — это не модпак Modrinth.');
  let index: MrIndex;
  try {
    index = JSON.parse(
      entry
        .getData()
        .toString('utf8')
        .replace(/^\uFEFF/, ''),
    ) as MrIndex;
  } catch {
    throw new Error('modrinth.index.json повреждён (не читается как JSON).');
  }
  if (!index || typeof index !== 'object') throw new Error('modrinth.index.json пуст.');
  if (index.game !== undefined && index.game !== 'minecraft') {
    throw new Error(`Модпак для игры «${String(index.game)}», а не для Minecraft.`);
  }
  if (index.formatVersion !== undefined && index.formatVersion !== 1) {
    throw new Error(`Неподдерживаемая версия формата .mrpack: ${String(index.formatVersion)}.`);
  }
  const deps = index.dependencies;
  const mc = deps?.['minecraft'];
  if (!deps || typeof mc !== 'string' || !mc) {
    throw new Error('В модпаке не указана версия Minecraft (dependencies.minecraft).');
  }
  if (index.files !== undefined && !Array.isArray(index.files)) {
    throw new Error('Поле files в modrinth.index.json имеет неверный формат.');
  }
  const total = zip.getEntries().reduce((n, e) => n + e.header.size, 0);
  if (total > MAX_UNPACKED_BYTES)
    throw new Error('Модпак слишком большой (больше 4 ГБ в распакованном виде).');
  return { zip, index, mcVersion: mc, ...resolveLoader(deps) };
}

/** Безопасно присоединяет относительный путь из модпака к папке инстанса. */
export function safeJoin(base: string, rel: string): string {
  const norm = rel.replace(/\\/g, '/');
  if (!norm || norm.startsWith('/') || /^[A-Za-z]:/.test(norm)) {
    throw new Error(`Небезопасный путь в модпаке: «${rel}».`);
  }
  const root = path.resolve(base);
  const full = path.resolve(root, norm);
  if (full !== root && !full.startsWith(root + path.sep)) {
    throw new Error(`Небезопасный путь в модпаке: «${rel}».`);
  }
  if (path.relative(root, full).toLowerCase() === META_FILE_NAME) {
    throw new Error(`Путь «${rel}» зарезервирован лаунчером.`);
  }
  return full;
}

export function pickDownloadUrl(urls: string[] | undefined): string | null {
  for (const u of urls ?? []) {
    try {
      const url = new URL(u);
      if (url.protocol === 'https:' && ALLOWED_HOSTS.includes(url.hostname)) return url.toString();
    } catch {
      /* пропускаем битый URL */
    }
  }
  return null;
}

/** Файлы, нужные клиенту (серверные пропускаются). */
export function clientFiles(index: MrIndex): MrFile[] {
  return (index.files ?? []).filter((f) => f.env?.client !== 'unsupported');
}

export function overrideEntries(zip: AdmZip): { prefix: string; entry: AdmZip.IZipEntry }[] {
  const out: { prefix: string; entry: AdmZip.IZipEntry }[] = [];
  for (const prefix of ['overrides/', 'client-overrides/']) {
    for (const entry of zip.getEntries()) {
      if (entry.isDirectory) continue;
      const name = entry.entryName.replace(/\\/g, '/');
      if (name.startsWith(prefix) && name.length > prefix.length) out.push({ prefix, entry });
    }
  }
  return out;
}
