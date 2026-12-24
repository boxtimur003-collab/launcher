import type { ModUpdate } from './types';

/** Only a fresh, exact match to the user's reviewed plan may be applied. */
export function selectUpdatePlan<T extends ModUpdate>(available: T[], selected: ModUpdate[]): T[] {
  const fail = (): never => { throw new Error('Список обновлений изменился. Проверьте его заново.'); };
  if (!Array.isArray(selected) || selected.length < 1 || selected.length > 2000) return fail();
  const sources = new Set<string>(), destinations = new Set<string>();
  const result: T[] = [];
  for (const chosen of selected) {
    if (!chosen || typeof chosen.fileName !== 'string' || typeof chosen.newFileName !== 'string') return fail();
    const matches = available.filter(x => x.fileName === chosen.fileName && x.newFileName === chosen.newFileName
      && x.version === chosen.version && x.oldSha1 === chosen.oldSha1 && x.newSha1 === chosen.newSha1);
    const source = chosen.fileName.toLowerCase(), destination = chosen.newFileName.toLowerCase();
    if (matches.length !== 1 || sources.has(source) || destinations.has(destination)) return fail();
    sources.add(source); destinations.add(destination); result.push(matches[0]!);
  }
  // Renames may not collide with another old source, including case-insensitive Windows names.
  if (result.some(x => x.fileName !== x.newFileName && sources.has(x.newFileName.toLowerCase()))) return fail();
  return result;
}
