/**
 * Начало номера NeoForge для версии игры:
 * 1.21.1 → «21.1.», 1.21 → «21.0.»; с 26.x номер из четырёх частей: 26.1 → «26.1.0.».
 */
export function neoForgePrefix(mc: string): string {
  const legacy = mc.startsWith('1.');
  const [major, minor, patch] = (legacy ? mc.slice(2) : mc).split('.');
  return legacy ? `${major}.${minor ?? '0'}.` : `${major}.${minor ?? '0'}.${patch ?? '0'}.`;
}
