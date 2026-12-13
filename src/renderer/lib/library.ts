import { LOADER_LABEL, type Instance, type LibSort, type LibSortDir } from '../../shared/types';

const RELEASE_RE = /^\d+(\.\d+){1,2}$/;

/**
 * Сравнение версий Minecraft. Релизы (1.20.4) сравниваются по числам;
 * снапшоты и прочее (24w14a, b1.7.3) считаются «меньше» релизов и сравниваются как строки.
 */
export function compareVersions(a: string, b: string): number {
  const ra = RELEASE_RE.test(a);
  const rb = RELEASE_RE.test(b);
  if (ra && rb) {
    const pa = a.split('.').map(Number);
    const pb = b.split('.').map(Number);
    for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
      const d = (pa[i] ?? 0) - (pb[i] ?? 0);
      if (d !== 0) return d;
    }
    return 0;
  }
  if (ra !== rb) return ra ? 1 : -1;
  return a.localeCompare(b, undefined, { numeric: true });
}

function byName(a: Instance, b: Instance): number {
  return a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });
}

export function sortInstances(list: Instance[], by: LibSort, dir: LibSortDir): Instance[] {
  const sign = dir === 'asc' ? 1 : -1;
  const primary = (a: Instance, b: Instance): number => {
    switch (by) {
      case 'name':
        return byName(a, b);
      case 'version':
        return compareVersions(a.mcVersion, b.mcVersion);
      case 'lastPlayed':
        return (a.lastPlayed ?? 0) - (b.lastPlayed ?? 0);
      case 'created':
        return a.createdAt - b.createdAt;
    }
  };
  // при равенстве — всегда по названию А→Я, чтобы порядок не «прыгал»
  return [...list].sort((a, b) => sign * primary(a, b) || byName(a, b));
}

export function matchesQuery(i: Instance, query: string): boolean {
  const tokens = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return true;
  const hay = [i.name, i.mcVersion, LOADER_LABEL[i.loader], i.loaderVersion ?? '', i.group ?? '']
    .join(' ')
    .toLowerCase();
  return tokens.every((t) => hay.includes(t));
}

export interface Section {
  /** null — «Без группы» */
  name: string | null;
  items: Instance[];
}

/** Имена групп: сохранённый порядок + группы, которые есть только у инстансов. */
export function allGroupNames(instances: Instance[], groupOrder: string[]): string[] {
  const names = [...groupOrder];
  for (const i of instances) if (i.group && !names.includes(i.group)) names.push(i.group);
  return names;
}

export function buildSections(
  instances: Instance[],
  groupOrder: string[],
  query: string,
  by: LibSort,
  dir: LibSortDir,
): Section[] {
  const q = query.trim();
  const filtered = q ? instances.filter((i) => matchesQuery(i, q)) : instances;
  const sections: Section[] = allGroupNames(instances, groupOrder).map((name) => ({
    name,
    items: sortInstances(
      filtered.filter((i) => i.group === name),
      by,
      dir,
    ),
  }));
  sections.push({
    name: null,
    items: sortInstances(
      filtered.filter((i) => !i.group),
      by,
      dir,
    ),
  });
  return q ? sections.filter((s) => s.items.length > 0) : sections;
}

/** Новый порядок групп после перетаскивания `moved` на место `target`. */
export function moveGroup(names: string[], moved: string, target: string): string[] {
  const from = names.indexOf(moved);
  const to = names.indexOf(target);
  if (from === -1 || to === -1 || from === to) return names;
  const next = [...names];
  next.splice(from, 1);
  next.splice(to, 0, moved);
  return next;
}
