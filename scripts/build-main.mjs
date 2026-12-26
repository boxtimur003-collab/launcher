import { build } from 'esbuild';
import { buildDefine } from './build-info.mjs';
import { assistantCleanupDefine } from './assistant-cleanup-assembly.mjs';

const common = {
  bundle: true,
  platform: 'node',
  target: 'node20',
  format: 'cjs',
  sourcemap: true,
  external: ['electron'],
  define: {...buildDefine,...await assistantCleanupDefine()},
  logLevel: 'info',
};

await build({ ...common, entryPoints: ['src/main/index.ts'], outfile: 'dist/main/index.js' });
await build({ ...common, entryPoints: ['src/preload/index.ts'], outfile: 'dist/preload/index.js' });
