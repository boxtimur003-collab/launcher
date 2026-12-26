import { build } from 'esbuild';
import { spawnSync } from 'node:child_process';
import { readdirSync, mkdirSync } from 'node:fs';
import {assistantCleanupDefine} from './assistant-cleanup-assembly.mjs';

mkdirSync('dist/tests', { recursive: true });
const entries = readdirSync('tests')
  .filter((f) => /\.test\.tsx?$/.test(f))
  .map((f) => `tests/${f}`);
// The React fixture is intentionally outside the Node-only TypeScript include.
entries.push('scripts/release-news-ui.test.tsx','scripts/updater-layout-ui.test.tsx','scripts/catalog-filters-ui.test.tsx','scripts/ordinary-admin-ui.test.tsx','scripts/map-catalog-ui.test.tsx','scripts/vpn-readiness-ui.test.tsx','scripts/own-guidance.test.tsx','scripts/hostvds-guidance-transport.test.ts','scripts/guidance-web-route.test.ts');
await build({
  entryPoints: entries,
  outdir: 'dist/tests',
  entryNames: '[name]',
  bundle: true,
  define:await assistantCleanupDefine(),
  platform: 'node',
  target: 'node20',
  format: 'cjs',
  logLevel: 'error',
  loader: { '.css': 'empty' },
});
const files = entries.map((f) => 'dist/tests/' + f.split('/').pop().replace(/\.tsx?$/, '.js'));
const r = spawnSync(process.execPath, ['--test', ...files, 'tests/gate-web.test.mjs', 'tests/cinema-final.test.mjs', 'tests/live-fx.test.mjs', 'tests/admin-accounts.test.mjs', 'tests/diagnostics-retention.test.mjs', 'tests/holiday-garland.test.mjs', 'tests/decor-preferences.test.mjs', 'tests/chat-preference-sync.test.mjs', 'tests/web-release-cache.test.mjs', 'tests/catalog-transport-ui.test.mjs', 'tests/login-ui-subset.test.mjs','scripts/assistant-dock-entry-fixture.mjs','functions/vpn-account-authority-draft.test.cjs','functions/vpn-account-sync-draft.test.cjs','functions/vpn-account-sync-retention-draft.test.cjs','functions/owner-enrollment.test.cjs','functions/owner-guidance-integration.test.cjs','tests/guidance-web-cache.test.mjs'], { stdio: 'inherit' });
process.exit(r.status ?? 1);
