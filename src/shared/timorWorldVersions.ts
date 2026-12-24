/** Exact packaged TimorCall world-bridge matrix; do not assume future versions work. */
const versions = new Set([
  '1.17.1', '1.18.2', '1.19.2', '1.19.4', '1.20.1', '1.20.6', '1.21.1',
  '1.21.4', '1.21.8', '1.21.11', '26.1', '26.1.1', '26.1.2', '26.2', '26.3', '26.4', '26.4.1',
]);

export function supportsTimorWorld(loader: string, version: string): boolean {
  return ['fabric', 'forge', 'quilt'].includes(loader) && versions.has(version);
}
