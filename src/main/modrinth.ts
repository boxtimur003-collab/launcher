import fs from 'node:fs';
import path from 'node:path';
import { downloadFile, fetchJson, postJson, sha1File, type Report } from './download';
import { safeChild } from './gamedata';
import { importMrpack } from './mrpack';
import { runtimeDir } from './paths';
import { getInstance, instanceDir } from './instances';
import { log } from './logger';
import type {
  Instance,
  Loader,
  ModFile,
  ModrinthHit,
  ModrinthInstallResult,
  ModrinthSearchResult,
  ContentKind,
  ModUpdate,
} from '../shared/types';

const API = 'https://api.modrinth.com/v2';
const PAGE = 20;

function loaderFacet(loader: Loader): string[] {
  if (loader === 'quilt') return ['categories:quilt', 'categories:fabric'];
  return [`categories:${loader}`];
}

export async function searchMods(params: {
  query: string;
  mcVersion: string;
  loader: Loader;
  offset: number;
  kind?: ContentKind;
}): Promise<ModrinthSearchResult> {
  const kind = params.kind ?? 'mod';
  if (kind === 'mod' && params.loader === 'vanilla') {
    throw new Error(
      'Для Vanilla-инстанса моды недоступны: выберите Fabric, Forge, Quilt или NeoForge.',
    );
  }
  const facets = [[`project_type:${kind}`]];
  // модпаки ищем по всем версиям: у них своя версия игры
  if (kind !== 'modpack') facets.push([`versions:${params.mcVersion}`]);
  if (kind === 'mod') facets.push(loaderFacet(params.loader));
  const url =
    `${API}/search?query=${encodeURIComponent(params.query)}` +
    `&facets=${encodeURIComponent(JSON.stringify(facets))}` +
    `&limit=${PAGE}&offset=${params.offset}`;
  const r = await fetchJson<{ hits: ModrinthHit[]; total_hits: number }>(url);
  return { hits: r.hits, total: r.total_hits };
}

interface MrVersion {
  id: string;
  project_id: string;
  version_number: string;
  files: {
    url: string;
    filename: string;
    primary: boolean;
    size: number;
    hashes: { sha1?: string };
  }[];
  dependencies: { project_id: string | null; version_id: string | null; dependency_type: string }[];
}

async function bestVersion(
  projectId: string,
  mc: string,
  loader: Loader,
  kind: ContentKind,
): Promise<MrVersion | null> {
  const loaders = loader === 'quilt' ? ['quilt', 'fabric'] : [loader];
  const url =
    `${API}/project/${encodeURIComponent(projectId)}/version` +
    `?game_versions=${encodeURIComponent(JSON.stringify([mc]))}` +
    (kind === 'mod' ? `&loaders=${encodeURIComponent(JSON.stringify(loaders))}` : '');
  const list = await fetchJson<MrVersion[]>(url);
  return list[0] ?? null;
}

/** Какие проекты Modrinth уже лежат в папке (по SHA1). Отключённые моды не трогаем. */
async function installedProjects(dir: string): Promise<Map<string, string[]>> {
  const out = new Map<string, string[]>();
  try {
    const byHash = new Map<string, string>();
    for (const name of fs.readdirSync(dir)) {
      if (/\.jar$/i.test(name)) byHash.set(await sha1File(path.join(dir, name)), name);
    }
    if (byHash.size === 0) return out;
    const found = await postJson<Record<string, MrVersion>>(`${API}/version_files`, {
      hashes: [...byHash.keys()],
      algorithm: 'sha1',
    });
    for (const [hash, v] of Object.entries(found)) {
      const name = byHash.get(hash);
      if (name) out.set(v.project_id, [...(out.get(v.project_id) ?? []), name]);
    }
  } catch (e) {
    log.warn(`Не удалось проверить установленные моды: ${(e as Error).message}`);
  }
  return out;
}

export async function installMod(
  instanceId: string,
  projectId: string,
  onStep: (message: string) => void,
  kind: Exclude<ContentKind, 'modpack'> = 'mod',
): Promise<ModrinthInstallResult> {
  const inst = getInstance(instanceId);
  if (kind === 'mod' && inst.loader === 'vanilla') {
    throw new Error('В Vanilla-инстанс моды установить нельзя.');
  }
  const folder = { mod: 'mods', resourcepack: 'resourcepacks', shader: 'shaderpacks' }[kind];
  const modsDir = path.join(instanceDir(instanceId), folder);
  fs.mkdirSync(modsDir, { recursive: true });

  const result: ModrinthInstallResult = { installed: [], skipped: [] };
  const present = kind === 'mod' ? await installedProjects(modsDir) : new Map<string, string[]>();
  const visited = new Set<string>();

  const visit = async (pid: string, isDependency: boolean): Promise<void> => {
    if (visited.has(pid)) return;
    visited.add(pid);
    const v = await bestVersion(pid, inst.mcVersion, inst.loader, kind);
    if (!v) {
      if (isDependency) {
        result.skipped.push(`${pid} (нет версии для ${inst.mcVersion} / ${inst.loader})`);
        return;
      }
      throw new Error(
        `У этого мода нет файла для Minecraft ${inst.mcVersion} и загрузчика ${inst.loader}.`,
      );
    }
    const file = v.files.find((f) => f.primary) ?? v.files[0];
    if (!file) throw new Error('У версии мода нет файлов для скачивания.');
    onStep(`Скачивание ${file.filename}…`);
    const safeName = path.basename(file.filename);
    await downloadFile(file.url, path.join(modsDir, safeName), {
      sha1: file.hashes.sha1,
      size: file.size,
    });
    // прежнюю версию того же мода убираем только после успешной загрузки новой
    for (const old of present.get(v.project_id) ?? []) {
      if (old !== safeName) fs.rmSync(path.join(modsDir, old), { force: true });
    }
    result.installed.push(safeName);
    log.info(`Modrinth: установлен ${safeName} в ${instanceId}`);
    for (const dep of v.dependencies) {
      if (dep.dependency_type === 'required' && dep.project_id) await visit(dep.project_id, true);
    }
  };

  await visit(projectId, false);
  return result;
}

export function listMods(instanceId: string): ModFile[] {
  const dir = path.join(instanceDir(instanceId), 'mods');
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .filter((f) => f.isFile() && /\.jar(\.disabled)?$/i.test(f.name))
    .map((f) => ({ fileName: f.name, size: fs.statSync(path.join(dir, f.name)).size }))
    .sort((a, b) => a.fileName.localeCompare(b.fileName));
}

export function removeMod(instanceId: string, fileName: string): void {
  const dir = path.join(instanceDir(instanceId), 'mods');
  const safe = path.basename(fileName);
  fs.rmSync(path.join(dir, safe), { force: true });
}

export function toggleMod(instanceId: string, fileName: string): void {
  const file = safeChild(path.join(instanceDir(instanceId), 'mods'), fileName);
  const next = /\.disabled$/i.test(file) ? file.replace(/\.disabled$/i, '') : `${file}.disabled`;
  if (fs.existsSync(next)) throw new Error('Файл с таким именем уже есть в папке mods.');
  fs.renameSync(file, next);
}

interface PendingUpdate extends ModUpdate {
  url: string;
  sha1?: string;
  size: number;
}

/** Ищет обновления по SHA1 файлов. Моды не из Modrinth пропускаются. */
async function findUpdates(instanceId: string): Promise<PendingUpdate[]> {
  const inst = getInstance(instanceId);
  if (inst.loader === 'vanilla') return [];
  const dir = path.join(instanceDir(instanceId), 'mods');
  const byHash = new Map<string, string>();
  for (const m of listMods(instanceId)) {
    if (/\.disabled$/i.test(m.fileName)) continue;
    byHash.set(await sha1File(path.join(dir, m.fileName)), m.fileName);
  }
  if (byHash.size === 0) return [];
  const latest = await postJson<Record<string, MrVersion>>(`${API}/version_files/update`, {
    hashes: [...byHash.keys()],
    algorithm: 'sha1',
    loaders: inst.loader === 'quilt' ? ['quilt', 'fabric'] : [inst.loader],
    game_versions: [inst.mcVersion],
  });
  const out: PendingUpdate[] = [];
  for (const [hash, v] of Object.entries(latest)) {
    const fileName = byHash.get(hash);
    const file = v.files.find((f) => f.primary) ?? v.files[0];
    if (!fileName || !file || v.files.some((f) => f.hashes.sha1 === hash)) continue;
    out.push({
      fileName,
      newFileName: path.basename(file.filename),
      version: v.version_number,
      url: file.url,
      sha1: file.hashes.sha1,
      size: file.size,
    });
  }
  return out;
}

export async function checkUpdates(instanceId: string): Promise<ModUpdate[]> {
  return (await findUpdates(instanceId)).map(({ fileName, newFileName, version }) => ({
    fileName,
    newFileName,
    version,
  }));
}

export async function updateMods(instanceId: string, onStep: (m: string) => void): Promise<number> {
  const dir = path.join(instanceDir(instanceId), 'mods');
  const list = await findUpdates(instanceId);
  for (const u of list) {
    onStep(`Обновление ${u.fileName}…`);
    // старый файл удаляем только после успешной загрузки нового
    await downloadFile(u.url, path.join(dir, u.newFileName), { sha1: u.sha1, size: u.size });
    if (u.newFileName !== u.fileName) fs.rmSync(path.join(dir, u.fileName), { force: true });
  }
  return list.length;
}

/** Скачивает последнюю версию модпака и создаёт из неё инстанс. */
export async function installModpack(
  projectId: string,
  makeReport: (inst: Instance) => Report,
): Promise<Instance> {
  const versions = await fetchJson<MrVersion[]>(
    `${API}/project/${encodeURIComponent(projectId)}/version`,
  );
  const files = versions[0]?.files ?? [];
  const file = files.find((f) => f.primary) ?? files[0];
  if (!file || !/\.mrpack$/i.test(file.filename)) {
    throw new Error('У этого модпака нет файла .mrpack.');
  }
  const tmp = path.join(runtimeDir, 'modpacks', path.basename(file.filename));
  await downloadFile(file.url, tmp, { sha1: file.hashes.sha1, size: file.size });
  try {
    return await importMrpack(tmp, null, makeReport);
  } finally {
    fs.rmSync(tmp, { force: true });
  }
}
