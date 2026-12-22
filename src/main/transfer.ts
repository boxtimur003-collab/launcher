/**
 * Перенос настроек игры из одной сборки в другую. Не зависит от Electron — покрыт тестами.
 * Перед изменением options.txt прежний файл копируется в timor-backups.
 */
import fs from 'node:fs';
import path from 'node:path';
import type { TransferParts, TransferResult } from '../shared/types';

const CONTROL = /^(key_|mouse|invert[XY]?[Mm]ouse|toggle(Crouch|Sprint|Attack|Use)|autoJump|rawMouseInput|discrete_mouse_scroll|touchscreen|sneakToggled|sprintWindow)/;
/** Эти строки описывают саму сборку и как «настройки» не переносятся. */
const OWN = new Set(['version', 'resourcePacks', 'incompatibleResourcePacks', 'lastServer']);

export interface TransferSide {
  dir: string;
  mcVersion: string;
}
/** Скачивает ресурспак под версию новой сборки; null — оставить копию файла. */
export type PackUpgrade = (file: string) => Promise<string | null>;

/** С 1.13 клавиши записаны словами (key.keyboard.w), раньше — числами. */
export function modernKeys(mc: string): boolean {
  const old = /^1\.(\d+)/.exec(mc);
  return !old || Number(old[1]) >= 13;
}

function readOptions(dir: string): Map<string, string> {
  const out = new Map<string, string>();
  try {
    for (const line of fs.readFileSync(path.join(dir, 'options.txt'), 'utf8').split(/\r?\n/)) {
      const i = line.indexOf(':');
      if (i > 0) out.set(line.slice(0, i), line.slice(i + 1));
    }
  } catch {
    /* файла ещё нет: игра не запускалась */
  }
  return out;
}

function packList(value: string | undefined): string[] {
  try {
    const v: unknown = JSON.parse(value ?? '[]');
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export async function transferSettings(
  from: TransferSide,
  to: TransferSide,
  parts: TransferParts,
  upgrade: PackUpgrade = async () => null,
): Promise<TransferResult> {
  const result: TransferResult = { done: [], warnings: [] };
  const source = readOptions(from.dir);
  const target = readOptions(to.dir);
  const fresh = target.size === 0;
  const next = new Map(target);

  if ((parts.controls || parts.game) && source.size === 0) {
    result.warnings.push('В исходной сборке ещё нет настроек: запустите её хотя бы раз.');
  } else if (parts.controls || parts.game) {
    // В новый файл пишем версию источника: по ней игра сама переведёт старые значения.
    const version = source.get('version');
    if (fresh && version) next.set('version', version);
    // Старые числовые клавиши в новой игре переведутся, только если файл новый.
    const sameKeys = modernKeys(from.mcVersion) === modernKeys(to.mcVersion) || (fresh && modernKeys(to.mcVersion));
    let skippedKeys = false;
    for (const [key, value] of source) {
      if (OWN.has(key)) continue;
      const control = CONTROL.test(key);
      if (control ? !parts.controls : !parts.game) continue;
      if (key.startsWith('key_') && !sameKeys) {
        skippedKeys = true;
        continue;
      }
      next.set(key, value);
    }
    if (skippedKeys) result.warnings.push('Клавиши не перенесены: у этих версий игры разный формат.');
    if (parts.controls) result.done.push('управление');
    if (parts.game) result.done.push('настройки игры');
  }

  if (parts.packs) {
    const dir = path.join(from.dir, 'resourcepacks');
    const names = fs.existsSync(dir) ? fs.readdirSync(dir).filter((n) => !n.startsWith('.')) : [];
    const renamed = new Map<string, string>();
    for (const name of names) {
      const src = path.join(dir, name);
      const dest = path.join(to.dir, 'resourcepacks');
      fs.mkdirSync(dest, { recursive: true });
      let installed: string | null = null;
      if (from.mcVersion !== to.mcVersion && /\.zip$/i.test(name)) {
        try {
          installed = await upgrade(src);
        } catch (e) {
          result.warnings.push(`${name}: ${(e as Error).message} Скопирован прежний файл.`);
        }
      }
      if (!installed) fs.cpSync(src, path.join(dest, name), { recursive: true, force: false });
      renamed.set(name, installed ?? name);
    }
    // Включаем те же паки, что были включены; паки самой сборки не убираем.
    const prefix = modernKeys(to.mcVersion) ? 'file/' : '';
    const enabled = packList(source.get('resourcePacks')).flatMap((entry) => {
      const now = renamed.get(entry.replace(/^file\//, ''));
      return now ? [prefix + now] : [];
    });
    if (enabled.length) {
      const current = packList(next.get('resourcePacks'));
      if (!current.length && modernKeys(to.mcVersion)) current.push('vanilla');
      if (fresh && !next.has('version') && source.has('version')) next.set('version', source.get('version')!);
      next.set('resourcePacks', JSON.stringify([...current.filter((x) => !enabled.includes(x)), ...enabled]));
    }
    if (names.length) result.done.push(`ресурспаки (${names.length})`);
  }

  if (parts.servers) {
    const src = path.join(from.dir, 'servers.dat');
    const dest = path.join(to.dir, 'servers.dat');
    if (fs.existsSync(src)) {
      backup(to.dir, 'servers.dat');
      fs.mkdirSync(to.dir, { recursive: true });
      fs.copyFileSync(src, dest);
      result.done.push('серверы');
    }
  }

  if ([...next].some(([k, v]) => target.get(k) !== v)) {
    backup(to.dir, 'options.txt');
    fs.mkdirSync(to.dir, { recursive: true });
    fs.writeFileSync(path.join(to.dir, 'options.txt'), [...next].map(([k, v]) => `${k}:${v}`).join('\n') + '\n');
  }
  return result;
}

function backup(dir: string, name: string): void {
  const file = path.join(dir, name);
  if (!fs.existsSync(file)) return;
  const to = path.join(dir, 'timor-backups', new Date().toISOString().replace(/[:.]/g, '-'));
  fs.mkdirSync(to, { recursive: true });
  fs.copyFileSync(file, path.join(to, name));
}
