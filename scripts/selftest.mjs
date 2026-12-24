import { build } from 'esbuild';
import { spawnSync } from 'node:child_process';
import { readdirSync, mkdirSync } from 'node:fs';
import { windowsCleanupDefine } from './windows-cleanup-assembly.mjs';

mkdirSync('dist/tests', { recursive: true });
const entries = readdirSync('tests')
  .filter((f) => /\.test\.tsx?$/.test(f))
  .map((f) => `tests/${f}`);
// The React fixture is intentionally outside the Node-only TypeScript include.
entries.push('scripts/release-news-ui.test.tsx','scripts/updater-layout-ui.test.tsx','scripts/catalog-filters-ui.test.tsx');
await build({
  entryPoints: entries,
  outdir: 'dist/tests',
  entryNames: '[name]',
  bundle: true,
  define: await windowsCleanupDefine(),
  platform: 'node',
  target: 'node20',
  format: 'cjs',
  logLevel: 'error',
});
const files = entries.map((f) => 'dist/tests/' + f.split('/').pop().replace(/\.tsx?$/, '.js'));
const r = spawnSync(process.execPath, ['--test', ...files, 'tests/gate-web.test.mjs', 'tests/cinema-final.test.mjs', 'tests/live-fx.test.mjs', 'tests/admin-accounts.test.mjs', 'tests/diagnostics-retention.test.mjs', 'tests/holiday-garland.test.mjs', 'tests/decor-preferences.test.mjs'], { stdio: 'inherit' });
process.exit(r.status ?? 1);
