import {isAssistantMutating} from './assistantInstanceGuard';
import fs from 'node:fs';
import path from 'node:path';
import { nativeImage, shell } from 'electron';
import { getSettings } from './store';
import { installLoader } from './loaders';
import { versionJsonPath } from './mojang';
import { log } from './logger';
import type { Report } from './download';
import { dropManagedMods } from './managed-mods';
import { writeFileAtomic } from './atomic';
import { sharedTasks } from './shared-task';
import type { CreateInstanceInput, Instance, InstancePatch } from '../shared/types';
import { isBuildArtwork, normalizeBuildArtwork, readIconArtwork, isBuildIcon, normalizeBuildIcon, type BuildArtworkId, type BuildIconId } from '../shared/buildArtwork';

const META_FILE = 'timor-instance.json';
const ICON_FILE = 'timor-icon.png';

export function instancesRoot(): string {
  const dir = getSettings().instancesDir;
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function safeDirName(name: string): string {
  const noControl = [...name].filter((ch) => ch.charCodeAt(0) >= 32).join('');
  const cleaned = noControl
    .replace(/[<>:"/\\|?*]/g, '_')
    .replace(/[. ]+$/g, '')
    .trim();
  const base = cleaned || 'Instance';
  return /^(con|prn|aux|nul|com\d|lpt\d)$/i.test(base) ? `_${base}` : base;
}

export function uniqueId(name: string): string {
  const root = instancesRoot();
  const base = safeDirName(name).slice(0, 60);
  let id = base;
  let n = 2;
  while (fs.existsSync(path.join(root, id))) id = `${base} (${n++})`;
  return id;
}

export function instanceDir(id: string): string {
  if (!id || id !== path.basename(id) || id === '.' || id === '..') {
    throw new Error('Некорректный идентификатор инстанса.');
  }
  return path.join(instancesRoot(), id);
}

function readMeta(dir: string): Instance | null {
  const file = path.join(dir, META_FILE);
  try {
    const data = JSON.parse(fs.readFileSync(file, 'utf8')) as Instance;
    data.id = path.basename(dir);
    if (typeof data.group !== 'string' || !data.group) data.group = null;
    data.artwork = normalizeBuildArtwork(data.artwork);
    data.iconArtwork = readIconArtwork(data.iconArtwork, data.artwork);
    const icon = path.join(dir, ICON_FILE);
    data.icon = fs.existsSync(icon)
      ? `data:image/png;base64,${fs.readFileSync(icon).toString('base64')}`
      : null;
    return data;
  } catch {
    return null;
  }
}

export function listInstances(): Instance[] {
  const root = instancesRoot();
  const out: Instance[] = [];
  for (const d of fs.readdirSync(root, { withFileTypes: true })) {
    if (!d.isDirectory()) continue;
    const meta = readMeta(path.join(root, d.name));
    if (meta) out.push(meta);
  }
  return out.sort((a, b) => (b.lastPlayed ?? b.createdAt) - (a.lastPlayed ?? a.createdAt));
}

export function getInstance(id: string): Instance {
  const meta = readMeta(instanceDir(id));
  if (!meta) throw new Error(`Инстанс «${id}» не найден.`);
  return meta;
}

export function saveInstance(inst: Instance): void {
  if(isAssistantMutating(inst.id))throw new Error('Дождитесь завершения изменения ОЗУ.');
  const dir = instanceDir(inst.id);
  fs.mkdirSync(dir, { recursive: true });
  writeFileAtomic(path.join(dir, META_FILE), JSON.stringify({ ...inst, icon: undefined }, null, 2));
}

export function createInstanceRecord(
  input: CreateInstanceInput,
  extra: Partial<Instance> = {},
): Instance {
  const name = input.name.trim();
  if (!name) throw new Error('Введите название инстанса.');
  if (!input.mcVersion) throw new Error('Выберите версию Minecraft.');
  if (input.loader !== 'vanilla' && !input.loaderVersion) {
    throw new Error('Выберите версию загрузчика.');
  }
  const inst: Instance = {
    id: uniqueId(name),
    name,
    mcVersion: input.mcVersion,
    loader: input.loader,
    loaderVersion: input.loader === 'vanilla' ? null : input.loaderVersion,
    versionId: null,
    installed: false,
    javaPath: '',
    ramMb: null,
    createdAt: Date.now(),
    lastPlayed: null,
    source: 'manual',
    group: null,
    artwork: normalizeBuildArtwork(input.artwork),
    iconArtwork: normalizeBuildIcon(input.iconArtwork),
    ...extra,
  };
  saveInstance(inst);
  return inst;
}

const installs = sharedTasks<Parameters<Report>, Instance>();

const filling = new Map<string,number>();

/** Пока в инстанс переносят файлы (импорт, модпак), запускать и менять его нельзя. */
export async function whileFilling<T>(id: string, fn: () => Promise<T>): Promise<T> {
  if(isAssistantMutating(id))throw new Error('Дождитесь завершения изменения ОЗУ.');
  filling.set(id,(filling.get(id)??0)+1);
  try {
    return await fn();
  } finally {
    const left=(filling.get(id)??1)-1;if(left>0)filling.set(id,left);else filling.delete(id);
  }
}

export function isFilling(id: string): boolean {
  return filling.has(id);
}

export function isInstalling(id: string): boolean {
  return installs.has(id) || filling.has(id);
}

/** Скачивает Minecraft и загрузчик, если ещё не установлены. */
export function ensureInstalled(inst: Instance, report: Report): Promise<Instance> {
  if(isAssistantMutating(inst.id))throw new Error('Дождитесь завершения изменения ОЗУ.');
  if (inst.installed && inst.versionId && fs.existsSync(versionJsonPath(inst.versionId))) {
    return Promise.resolve(inst);
  }
  return installs.run(inst.id, report, async (shared) => {
    log.info(
      `Установка инстанса ${inst.id}: MC ${inst.mcVersion}, ${inst.loader} ${inst.loaderVersion}`,
    );
    const versionId = await installLoader(
      inst.loader,
      inst.mcVersion,
      inst.loaderVersion,
      inst.javaPath,
      shared,
    );
    // пока качали, название или группу могли изменить: берём свежую запись
    const next: Instance = { ...getInstance(inst.id), versionId, installed: true };
    saveInstance(next);
    return next;
  });
}

export function deleteInstance(id: string): void {
  if(isAssistantMutating(id))throw new Error('Дождитесь завершения изменения ОЗУ.');
  const dir = instanceDir(id);
  if (!fs.existsSync(path.join(dir, META_FILE))) {
    throw new Error('Это не папка инстанса Тимор лаунчера — удаление отменено.');
  }
  fs.rmSync(dir, { recursive: true, force: true });
  log.info(`Инстанс удалён: ${id}`);
}

export async function openInstanceFolder(id: string): Promise<void> {
  const dir = instanceDir(id);
  fs.mkdirSync(dir, { recursive: true });
  const err = await shell.openPath(dir);
  if (err) throw new Error(`Не удалось открыть папку: ${err}`);
}

/** Уменьшает картинку до 128px и делает её иконкой инстанса. */
export function setInstanceIcon(id: string, sourceFile: string): void {
  const img = nativeImage.createFromPath(sourceFile);
  if (img.isEmpty()) throw new Error('Не удалось прочитать картинку (нужен PNG или JPG).');
  fs.writeFileSync(path.join(instanceDir(id), ICON_FILE), img.resize({ width: 128 }).toPNG());
}

export function setInstanceArtwork(id: string, value: BuildArtworkId | null): void {
  if (value !== null && !isBuildArtwork(value)) throw new Error('Неизвестный рисунок сборки.');
  saveInstance({ ...getInstance(id), artwork: value });
}

export function setInstanceIconArtwork(id: string, value: BuildIconId | null): void {
  if (value !== null && !isBuildIcon(value)) throw new Error('Неизвестный рисунок значка.');
  saveInstance({ ...getInstance(id), iconArtwork: value });
}

export function resetInstanceIcon(id: string): void {
  fs.rmSync(path.join(instanceDir(id), ICON_FILE), { force: true });
}

/** Изменение настроек. Смена версии или загрузчика требует переустановки при запуске. */
export function updateInstance(id: string, patch: InstancePatch): Instance {
  const cur = getInstance(id);
  const next: Instance = { ...cur, ...patch };
  next.name = next.name.trim();
  if (!next.name) throw new Error('Введите название инстанса.');
  if (next.loader === 'vanilla') next.loaderVersion = null;
  else if (!next.loaderVersion) throw new Error('Выберите версию загрузчика.');
  const versionChanged =
    next.mcVersion !== cur.mcVersion ||
    next.loader !== cur.loader ||
    next.loaderVersion !== cur.loaderVersion;
  if (next.mcVersion !== cur.mcVersion || next.loader !== cur.loader) {
    dropManagedMods(instanceDir(id));
  }
  if (versionChanged) {
    next.installed = false;
    next.versionId = null;
  }
  saveInstance(next);
  return next;
}

export function duplicateInstance(id: string): Instance {
  const src = getInstance(id);
  const name = `${src.name} (копия)`;
  const newId = uniqueId(name);
  fs.cpSync(instanceDir(id), instanceDir(newId), { recursive: true });
  const copy: Instance = {
    ...src,
    id: newId,
    name,
    createdAt: Date.now(),
    lastPlayed: null,
    playSeconds: 0,
    sourceDir: null,
    source: 'manual',
  };
  saveInstance(copy);
  return copy;
}
