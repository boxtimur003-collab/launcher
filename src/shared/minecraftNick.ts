/** Offline Minecraft identity is independent from the launcher account. */
export const MINECRAFT_NICK_MAX=16;
export const DEFAULT_MINECRAFT_NICK='Player';
export const MINECRAFT_NICK_HINT='3–16 символов: латиница, цифры и знак _';
export function isMinecraftNick(value:unknown):value is string {
  return typeof value==='string'&&/^[A-Za-z0-9_]{3,16}$/.test(value);
}
export function normalizeMinecraftNicks(nickname:unknown,nicknames:unknown):{nickname:string;nicknames:string[]} {
  const clean=Array.isArray(nicknames)?nicknames.filter(isMinecraftNick):[];
  const current=isMinecraftNick(nickname)?nickname:clean[0]??DEFAULT_MINECRAFT_NICK;
  return {nickname:current,nicknames:[...new Set([current,...clean])]};
}

/** Legacy Player-only state is indistinguishable from an untouched installation; ask once. */
export function hasConfiguredMinecraftNick(nickname:unknown,nicknames:unknown,configured:unknown):boolean {
  const normalized=normalizeMinecraftNicks(nickname,nicknames);
  if(configured===true)return isMinecraftNick(nickname);
  if(configured===false)return false;
  return normalized.nickname!==DEFAULT_MINECRAFT_NICK || normalized.nicknames.some(n=>n!==DEFAULT_MINECRAFT_NICK);
}
