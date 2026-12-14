/**
 * Данные игры внутри инстанса: перенос из Prism, миры, серверы, прогресс игрока.
 * Модуль не зависит от Electron — покрыт тестами.
 */
import fs from 'node:fs';
import path from 'node:path';
import { parseNbt, writeNbt, type Tag } from './nbt';
import type { ServerEntry } from '../shared/types';

/** То, что не имеет смысла переносить: логи, кэши и служебные файлы. */
const SKIP_TOP = new Set([
  'logs',
  'crash-reports',
  'natives',
  '.fabric',
  '.mixin.out',
  'timor-instance.json',
  'timor-icon.png',
  'timor-backups',
]);

export const BACKUP_DIR = 'timor-backups';

export interface CopyStats {
  copied: number;
  errors: string[];
}

function stamp(): string {
  return new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
}

function mtime(file: string): number {
  try {
    return fs.statSync(file).mtimeMs;
  } catch {
    return 0;
  }
}

/** Рекурсивное копирование: переходит по ссылкам, сохраняет даты, ничего не затирает. */
async function copyTree(
  from: string,
  to: string,
  stats: CopyStats,
  newerWins = false,
  seen = new Set<string>(),
): Promise<void> {
  try {
    const st = await fs.promises.stat(from);
    if (st.isDirectory()) {
      const real = await fs.promises.realpath(from);
      if (seen.has(real)) return;
      seen.add(real);
      await fs.promises.mkdir(to, { recursive: true });
      for (const name of await fs.promises.readdir(from)) {
        if (name === 'session.lock') continue;
        await copyTree(path.join(from, name), path.join(to, name), stats, newerWins, seen);
      }
      seen.delete(real);
    } else if (!fs.existsSync(to) || (newerWins && st.mtimeMs > mtime(to) + 2000)) {
      await fs.promises.copyFile(from, to);
      await fs.promises.utimes(to, st.atime, st.mtime);
      stats.copied++;
    }
  } catch (e) {
    stats.errors.push(`${path.basename(from)}: ${(e as Error).message}`);
  }
}

function backup(dest: string, rel: string, tag: string): void {
  const target = path.join(dest, BACKUP_DIR, tag, rel);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.renameSync(path.join(dest, rel), target);
}

const NEWER_WINS = new Set(['servers.dat', 'options.txt']);
/** Карты и метки миникарт: более новый файл из Prism заменяет здешний. */
const MAP_DIRS = new Set(['XaeroWaypoints', 'XaeroWorldMap', 'journeymap']);

function hasMods(dir: string): boolean {
  return fs.existsSync(dir) && fs.readdirSync(dir).some((f) => /\.jar(\.disabled)?$/i.test(f));
}

/**
 * Переносит всю игровую папку Prism в инстанс. Можно запускать повторно:
 * - миры, servers.dat и options.txt заменяются, только если в Prism они новее
 *   (прежняя версия уходит в timor-backups);
 * - остальные файлы добавляются, только если их ещё нет.
 * Папка Prism не изменяется.
 */
export async function transferGameData(
  src: string,
  dest: string,
  onStep?: (item: string) => void,
  skip: (name: string) => boolean = () => false,
): Promise<CopyStats> {
  const stats: CopyStats = { copied: 0, errors: [] };
  const tag = stamp();
  fs.mkdirSync(dest, { recursive: true });
  for (const name of fs.readdirSync(src)) {
    if (SKIP_TOP.has(name) || skip(name)) continue;
    onStep?.(name);
    const from = path.join(src, name);
    const to = path.join(dest, name);
    // свой набор модов не трогаем: иначе вернутся отключённые и задвоятся обновлённые
    if (name === 'mods' && hasMods(to)) continue;
    if (name === 'saves' && fs.existsSync(to)) {
      for (const world of fs.readdirSync(from)) {
        const wFrom = path.join(from, world);
        const wTo = path.join(to, world);
        const newer = mtime(path.join(wFrom, 'level.dat')) > mtime(path.join(wTo, 'level.dat'));
        if (fs.existsSync(wTo) && !newer) continue;
        try {
          if (fs.existsSync(wTo)) backup(dest, path.join('saves', world), tag);
          await copyTree(wFrom, wTo, stats);
        } catch (e) {
          stats.errors.push(`мир ${world}: ${(e as Error).message}`);
        }
      }
      continue;
    }
    if (NEWER_WINS.has(name) && fs.existsSync(to) && mtime(from) > mtime(to)) {
      try {
        backup(dest, name, tag);
      } catch (e) {
        stats.errors.push(`${name}: ${(e as Error).message}`);
      }
    }
    await copyTree(from, to, stats, MAP_DIRS.has(name));
  }
  return stats;
}

// ---------- прогресс игрока ----------

const PLAYER_DIRS: [string, string][] = [
  ['playerdata', '.dat'],
  ['players/data', '.dat'],
  ['advancements', '.json'],
  ['players/advancements', '.json'],
  ['stats', '.json'],
  ['players/stats', '.json'],
];

function uuidFromInts(a: number[]): string {
  const hex = a.map((n) => (n >>> 0).toString(16).padStart(8, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/** UUID хозяина одиночного мира из level.dat. */
export function worldOwner(worldDir: string): string | null {
  try {
    const root = parseNbt(fs.readFileSync(path.join(worldDir, 'level.dat')));
    const data = root.get('Data');
    if (data?.type !== 10) return null;
    const single = data.value.get('singleplayer_uuid');
    if (single?.type === 11) return uuidFromInts(single.value);
    const player = data.value.get('Player');
    if (player?.type !== 10) return null;
    const id = player.value.get('UUID');
    if (id?.type === 11) return uuidFromInts(id.value);
    const most = player.value.get('UUIDMost');
    const least = player.value.get('UUIDLeast');
    if (most?.type === 4 && least?.type === 4) {
      const half = (v: bigint): number[] => [Number(v >> 32n), Number(v & 0xffffffffn)];
      return uuidFromInts([...half(most.value), ...half(least.value)]);
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Мир, созданный под другим аккаунтом, хранит инвентарь, достижения и статистику
 * под старым UUID. Копирует их под текущий offline-UUID. Существующее не трогает.
 */
export function adoptPlayerData(gameDir: string, uuid: string): number {
  const saves = path.join(gameDir, 'saves');
  if (!fs.existsSync(saves)) return 0;
  let n = 0;
  for (const world of fs.readdirSync(saves)) {
    const dir = path.join(saves, world);
    const owner = worldOwner(dir);
    if (!owner || owner === uuid) continue;
    for (const [sub, ext] of PLAYER_DIRS) {
      const from = path.join(dir, sub, owner + ext);
      const to = path.join(dir, sub, uuid + ext);
      if (fs.existsSync(from) && !fs.existsSync(to)) {
        fs.copyFileSync(from, to);
        n++;
      }
    }
  }
  return n;
}

// ---------- servers.dat ----------

function readServerTags(gameDir: string): { root: Map<string, Tag>; list: Tag[] } {
  const file = path.join(gameDir, 'servers.dat');
  const root = fs.existsSync(file) ? parseNbt(fs.readFileSync(file)) : new Map<string, Tag>();
  const servers = root.get('servers');
  return { root, list: servers?.type === 9 ? servers.value : [] };
}

function text(t: Tag, key: string): string {
  const v = t.type === 10 ? t.value.get(key) : undefined;
  return v?.type === 8 ? v.value : '';
}

export function listServers(gameDir: string): ServerEntry[] {
  return readServerTags(gameDir).list.map((t) => ({
    name: text(t, 'name'),
    address: text(t, 'ip'),
  }));
}

function saveServers(gameDir: string, root: Map<string, Tag>, list: Tag[]): void {
  root.set('servers', { type: 9, itemType: 10, value: list });
  const file = path.join(gameDir, 'servers.dat');
  fs.mkdirSync(gameDir, { recursive: true });
  fs.writeFileSync(file + '.tmp', writeNbt(root));
  fs.renameSync(file + '.tmp', file);
}

export function addServer(gameDir: string, name: string, address: string): void {
  const ip = address.trim();
  if (!ip || /\s/.test(ip)) throw new Error('Введите адрес сервера без пробелов.');
  const { root, list } = readServerTags(gameDir);
  list.push({
    type: 10,
    value: new Map<string, Tag>([
      ['name', { type: 8, value: name.trim() || ip }],
      ['ip', { type: 8, value: ip }],
    ]),
  });
  saveServers(gameDir, root, list);
}

export function removeServer(gameDir: string, index: number): void {
  const { root, list } = readServerTags(gameDir);
  if (index < 0 || index >= list.length) throw new Error('Сервер не найден.');
  list.splice(index, 1);
  saveServers(gameDir, root, list);
}

// ---------- миры ----------

export function safeChild(dir: string, name: string): string {
  if (!name || name !== path.basename(name) || name === '.' || name === '..') {
    throw new Error('Некорректное имя файла.');
  }
  return path.join(dir, name);
}

export async function backupWorld(gameDir: string, world: string): Promise<string> {
  const from = safeChild(path.join(gameDir, 'saves'), world);
  const to = path.join(gameDir, BACKUP_DIR, stamp(), 'saves', world);
  const stats: CopyStats = { copied: 0, errors: [] };
  await copyTree(from, to, stats);
  if (stats.errors.length) throw new Error(`Копия неполная: ${stats.errors[0]}`);
  return to;
}

export function splitArgs(s: string): string[] {
  return (s.match(/(?:[^\s"]+|"[^"]*")+/g) ?? []).map((a) => a.replace(/"/g, ''));
}
