import { getSettings, setSettings } from './store';
import { getInstance, listInstances, saveInstance } from './instances';
import { MAX_GROUP_NAME } from '../shared/types';

export function normalizeGroupName(raw: string): string {
  const name = raw.replace(/\s+/g, ' ').trim();
  if (!name) throw new Error('Введите название группы.');
  if (name.length > MAX_GROUP_NAME) {
    throw new Error(`Название группы — не длиннее ${MAX_GROUP_NAME} символов.`);
  }
  return name;
}

function sameName(a: string, b: string): boolean {
  return a.toLowerCase() === b.toLowerCase();
}

/** Возвращает уже существующую группу с таким именем (без учёта регистра) или само имя. */
export function canonicalGroup(name: string): string {
  return getSettings().groups.find((g) => sameName(g, name)) ?? name;
}

/** Добавляет в конец списка группы, которых там ещё нет (порядок сохраняется). */
export function ensureGroups(names: string[]): void {
  const cur = getSettings().groups;
  const next = [...cur];
  for (const raw of names) {
    const name = raw.trim().slice(0, MAX_GROUP_NAME);
    if (name && !next.some((g) => sameName(g, name))) next.push(name);
  }
  if (next.length !== cur.length) setSettings({ groups: next });
}

export function createGroup(raw: string): string {
  const name = normalizeGroupName(raw);
  const groups = getSettings().groups;
  if (groups.some((g) => sameName(g, name))) throw new Error(`Группа «${name}» уже существует.`);
  setSettings({ groups: [...groups, name] });
  return name;
}

export function renameGroup(oldName: string, raw: string): string {
  const name = normalizeGroupName(raw);
  const s = getSettings();
  const idx = s.groups.indexOf(oldName);
  if (idx === -1) throw new Error(`Группа «${oldName}» не найдена.`);
  if (s.groups.some((g, i) => i !== idx && sameName(g, name))) {
    throw new Error(`Группа «${name}» уже существует.`);
  }
  const groups = [...s.groups];
  groups[idx] = name;
  const collapsedGroups = s.collapsedGroups.map((g) => (g === oldName ? name : g));
  for (const inst of listInstances()) {
    if (inst.group === oldName) saveInstance({ ...inst, group: name });
  }
  setSettings({ groups, collapsedGroups });
  return name;
}

/** Удаляет группу; инстансы остаются, просто теряют группу. */
export function removeGroup(name: string): void {
  const s = getSettings();
  for (const inst of listInstances()) {
    if (inst.group === name) saveInstance({ ...inst, group: null });
  }
  setSettings({
    groups: s.groups.filter((g) => g !== name),
    collapsedGroups: s.collapsedGroups.filter((g) => g !== name),
  });
}

export function reorderGroups(names: string[]): void {
  const cur = getSettings().groups;
  const ordered = names.filter((n, i) => cur.includes(n) && names.indexOf(n) === i);
  const rest = cur.filter((g) => !ordered.includes(g));
  setSettings({ groups: [...ordered, ...rest] });
}

export function setInstanceGroup(id: string, group: string | null): void {
  const inst = getInstance(id);
  if (group === null) {
    saveInstance({ ...inst, group: null });
    return;
  }
  const name = canonicalGroup(normalizeGroupName(group));
  ensureGroups([name]);
  saveInstance({ ...inst, group: name });
}
