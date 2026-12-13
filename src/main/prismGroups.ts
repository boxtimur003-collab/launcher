import fs from 'node:fs';
import path from 'node:path';
import { MAX_GROUP_NAME } from '../shared/types';

export interface PrismGroups {
  /** Группы в порядке файла. */
  order: string[];
  /** Имя папки инстанса → группа. */
  byInstance: Map<string, string>;
}

/**
 * Читает instances/instgroups.json Prism:
 * { "formatVersion": "1", "groups": { "Имя": { "hidden": false, "instances": ["папка", ...] } } }
 * Повреждённый или отсутствующий файл — не ошибка: просто нет групп.
 */
export function readPrismGroups(instancesDir: string, warn?: (msg: string) => void): PrismGroups {
  const out: PrismGroups = { order: [], byInstance: new Map() };
  const file = path.join(instancesDir, 'instgroups.json');
  if (!fs.existsSync(file)) return out;
  try {
    const raw = fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '');
    const data = JSON.parse(raw) as { groups?: Record<string, { instances?: unknown }> };
    if (!data || typeof data.groups !== 'object' || data.groups === null) return out;
    for (const [rawName, g] of Object.entries(data.groups)) {
      const name = rawName.replace(/\s+/g, ' ').trim().slice(0, MAX_GROUP_NAME);
      if (!name || !g || !Array.isArray(g.instances)) continue;
      if (!out.order.includes(name)) out.order.push(name);
      for (const dir of g.instances) {
        if (typeof dir === 'string' && !out.byInstance.has(dir)) out.byInstance.set(dir, name);
      }
    }
  } catch (e) {
    warn?.(`instgroups.json не прочитан, группы Prism пропущены: ${(e as Error).message}`);
    return { order: [], byInstance: new Map() };
  }
  return out;
}
