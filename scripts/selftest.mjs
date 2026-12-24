import { build } from 'esbuild';
import { spawnSync } from 'node:child_process';
import { readdirSync, mkdirSync } from 'node:fs';

mkdirSync('dist/tests', { recursive: true });
const entries = readdirSync('tests')
  .filter((f) => f.endsWith('.test.ts'))
  .map((f) => `tests/${f}`);
await build({
  entryPoints: entries,
  outdir: 'dist/tests',
  bundle: true,
  platform: 'node',
  target: 'node20',
  format: 'cjs',
  logLevel: 'error',
});
const files = entries.map((f) => f.replace('tests/', 'dist/tests/').replace(/\.ts$/, '.js'));
const r = spawnSync(process.execPath, ['--test', ...files, 'tests/gate-web.test.mjs', 'tests/cinema-final.test.mjs', 'tests/live-fx.test.mjs', 'tests/admin-accounts.test.mjs', 'tests/holiday-garland.test.mjs'], { stdio: 'inherit' });
process.exit(r.status ?? 1);
