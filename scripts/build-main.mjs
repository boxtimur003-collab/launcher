import { build } from 'esbuild';
import { buildDefine } from './build-info.mjs';
import { windowsCleanupDefine } from './windows-cleanup-assembly.mjs';

const common = {
  bundle: true,
  platform: 'node',
  target: 'node20',
  format: 'cjs',
  sourcemap: true,
  external: ['electron'],
  define: buildDefine,
  logLevel: 'info',
};

await build({ ...common, define:{...buildDefine,...await windowsCleanupDefine()}, entryPoints: ['src/main/index.ts'], outfile: 'dist/main/index.js' });
await build({ ...common, entryPoints: ['src/preload/index.ts'], outfile: 'dist/preload/index.js' });
