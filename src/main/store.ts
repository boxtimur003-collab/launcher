import { isStyleName } from '../shared/styles';
import { DEFAULT_MINECRAFT_NICK, MINECRAFT_NICK_HINT, isMinecraftNick, normalizeMinecraftNicks, hasConfiguredMinecraftNick } from '../shared/minecraftNick';
import Store from 'electron-store';
import os from 'node:os';
import { defaultInstancesDir } from './paths';
import { DEFAULT_PARTS, LIB_SORT_LABEL, type Settings } from '../shared/types';

function defaultRam(): number {
  const totalMb = Math.floor(os.totalmem() / 1024 / 1024);
  return Math.max(2048, Math.min(4096, Math.floor(totalMb / 2 / 512) * 512));
}

const defaults: Settings = {
  nickname: DEFAULT_MINECRAFT_NICK,
  nicknames: [],
  nicknameConfigured: false,
  javaPath: '',
  ramMb: defaultRam(),
  instancesDir: defaultInstancesDir,
  theme: 'dark',
  accent: 'green',
  lastInstanceId: null,
  pinnedInstanceIds: [],
  prismBannerDismissed: false,
  groups: [],
  collapsedGroups: [],
  libSort: 'lastPlayed',
  libSortDir: 'desc',
  closeToTray: true,
  autostart: false,
  shareActivity: true,
  autoMods: true,
  style: 'classic',
  ownerHidden: false,
  baseInstanceId: null,
  autoTransfer: false,
  transferParts: DEFAULT_PARTS,
};

const store = new Store<{ settings: Partial<Settings> }>({
  name: 'config',
  defaults: { settings: {} },
});

export function getSettings(): Settings {
  const saved = store.get('settings') ?? {};
  const merged: Settings = { ...defaults, ...saved };
  if (!merged.instancesDir) merged.instancesDir = defaults.instancesDir;
  merged.nicknameConfigured = hasConfiguredMinecraftNick(saved.nickname, saved.nicknames, saved.nicknameConfigured);
  Object.assign(merged, normalizeMinecraftNicks(merged.nickname, merged.nicknames));
  if (!merged.nicknameConfigured) merged.nicknames = merged.nicknames.filter(n => n !== DEFAULT_MINECRAFT_NICK);
  merged.pinnedInstanceIds = Array.isArray(merged.pinnedInstanceIds)
    ? [...new Set(merged.pinnedInstanceIds.filter((id) => typeof id === 'string'))].slice(0, 40) : [];
  if (!Array.isArray(merged.groups)) merged.groups = [];
  if (!Array.isArray(merged.collapsedGroups)) merged.collapsedGroups = [];
  if (!(merged.libSort in LIB_SORT_LABEL)) merged.libSort = defaults.libSort;
  if (merged.libSortDir !== 'asc' && merged.libSortDir !== 'desc') {
    merged.libSortDir = defaults.libSortDir;
  }
  merged.closeToTray = merged.closeToTray !== false;
  merged.autostart = merged.autostart === true;
  merged.shareActivity = merged.shareActivity !== false;
  merged.autoMods = merged.autoMods !== false;
  if (!isStyleName(merged.style)) merged.style = 'classic';
  merged.ownerHidden = merged.ownerHidden === true;
  merged.autoTransfer = merged.autoTransfer === true;
  merged.transferParts = { ...DEFAULT_PARTS, ...merged.transferParts };
  return merged;
}

export function setSettings(patch: Partial<Settings>): Settings {
  const next: Settings = { ...getSettings(), ...patch };
  if (!isMinecraftNick(next.nickname)) throw new Error(`Ник Minecraft: ${MINECRAFT_NICK_HINT}.`);
  Object.assign(next, normalizeMinecraftNicks(next.nickname, next.nicknames));
  // Only an explicit validated nickname patch records user selection.
  next.nicknameConfigured = patch.nickname !== undefined ? true : getSettings().nicknameConfigured;
  if (!next.nicknameConfigured) next.nicknames = next.nicknames.filter(n => n !== DEFAULT_MINECRAFT_NICK);
  if (!Number.isFinite(next.ramMb) || next.ramMb < 512) {
    throw new Error('Минимум оперативной памяти — 512 МБ.');
  }
  store.set('settings', next);
  return next;
}
