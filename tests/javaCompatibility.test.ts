import test from 'node:test';
import assert from 'node:assert/strict';
import { javaCompatible, selectCompatibleJava } from '../src/main/javaPolicy';
import { explainPublicLoaderError } from '../src/main/loaderNetworkError';
import { explainPreparation } from '../src/main/launchPreflight';
import type { JavaInfo } from '../src/shared/types';

const java = (major: number): JavaInfo => ({path: `java-${major}`, version: `${major}.0.1`, major});
function fixture(majors: number[]) {
  const values = majors.map(java);
  const calls: string[] = [];
  return {
    calls,
    io: {
      exists: (p: string) => values.some((v) => v.path === p),
      probe: async (p: string) => values.find((v) => v.path === p) ?? null,
      detect: async () => { calls.push('detect'); return values; },
      download: async (required: number) => { calls.push(`download:${required}`); return `managed-${required}`; },
      ignoredGlobal: (actual: number, required: number) => { calls.push(`ignored:${actual}:${required}`); },
    },
  };
}

test('1.19.2 Java17 must not reuse newer Java21 or Java25', async () => {
  const f = fixture([25, 21]);
  assert.equal(await selectCompatibleJava(17, '', '', f.io), 'managed-17');
  assert.deepEqual(f.calls, ['detect', 'download:17']);
});
test('1.19.2 picks existing Java17 even if newer global Java is set', async () => {
  const f = fixture([25, 21, 17]);
  assert.equal(await selectCompatibleJava(17, '', 'java-21', f.io), 'java-17');
  assert.deepEqual(f.calls, ['ignored:21:17', 'detect']);
});
test('1.19.2 ignores incompatible global Java8, but honors explicit compatible instance path', async () => {
  const f = fixture([21, 17, 8]);
  assert.equal(await selectCompatibleJava(17, '', 'java-8', f.io), 'java-17');
  assert.deepEqual(f.calls, ['ignored:8:17', 'detect']);
  f.calls.length = 0;
  assert.equal(await selectCompatibleJava(17, 'java-17', 'java-21', f.io), 'java-17');
  assert.deepEqual(f.calls, []);
});
test('explicit incompatible instance path is rejected, not changed', async () => {
  const f = fixture([21, 17, 8]);
  await assert.rejects(selectCompatibleJava(17, 'java-21', 'java-17', f.io), /слишком новая.*Java 17/);
  await assert.rejects(selectCompatibleJava(17, 'java-8', 'java-17', f.io), /слишком старая.*Java 17/);
  await assert.rejects(selectCompatibleJava(17, 'missing', 'java-17', f.io), /не найдена по пути/);
  assert.deepEqual(f.calls, []);
});
test('16-era Minecraft retains existing Java17 fallback; old 8 and current 21 remain exact', async () => {
  const f = fixture([25, 21, 17, 16, 8]);
  assert.equal(await selectCompatibleJava(16, '', '', f.io), 'java-16');
  assert.equal(await selectCompatibleJava(8, '', '', f.io), 'java-8');
  assert.equal(await selectCompatibleJava(21, '', '', f.io), 'java-21');
  const g = fixture([21, 17]);
  assert.equal(await selectCompatibleJava(16, '', '', g.io), 'java-17');
  assert.equal(await selectCompatibleJava(16, 'java-17', '', g.io), 'java-17');
  assert.equal(await selectCompatibleJava(8, '', '', g.io), 'managed-8');
  assert.equal(await selectCompatibleJava(21, '', '', fixture([25]).io), 'managed-21');
});
test('cached/downloaded runtime check uses the same bounded compatible major', () => {
  for (const [required, accepted] of [[8,[8]], [16,[16,17]], [17,[17]], [21,[21]], [25,[25]]] as const) {
    for (const major of [8,16,17,21,25]) {
      assert.equal(javaCompatible(required, major), (accepted as readonly number[]).includes(major));
    }
  }
});
test('preflight recognizes explicitly chosen newer Java as incompatible (and older unchanged)', () => {
  for (const problem of ['старая','новая']) {
    const d = explainPreparation(new Error(`Выбранная Java 21 слишком ${problem}: для этой версии нужна Java 17.`), 'java');
    assert.equal(d.kind, 'java-version');
    assert.equal(d.confidence, 'clear');
  }
});
test('Fabric public metadata and libraries refusals are not game-account login', () => {
  for (const [status, domain, name] of [[401,'meta.fabricmc.net','Unauthorized'], [403,'maven.fabricmc.net','Forbidden'], [407,'meta.fabricmc.net','Proxy Authentication Required']] as const) {
    const original = new Error(`Не удалось загрузить данные: HTTP ${status} ${name} — https://${domain}/public/path`);
    const error = explainPublicLoaderError('fabric', original);
    assert.equal(error.cause, original);
    assert.match(error.message, new RegExp(`Fabric:.*HTTP ${status}`));
    assert.match(error.message, /Вход в аккаунт Minecraft или Google.*не нужен/);
    const diagnosis = explainPreparation(error,'install');
    assert.match(diagnosis.title, /Не удалось загрузить Fabric/);
    assert.match(diagnosis.explanation, /не подтверждает ошибку входа/);
  }
  assert.match(explainPublicLoaderError('quilt',new Error('HTTP 401 Unauthorized — https://meta.quiltmc.org/v3/versions')).message,/Quilt:/);
});
test('unrelated errors and unrelated hosts remain unchanged', () => {
  for (const message of ['HTTP 401 Unauthorized — https://login.live.com/account',
    'HTTP 404 Not Found — https://meta.fabricmc.net/v2/versions',
    'HTTP 401 Unauthorized — https://meta.fabricmc.net.evil.example/v2',
    'unexpected JSON response','Minecraft session expired']) {
    const original = new Error(message);
    assert.equal(explainPublicLoaderError('fabric',original),original);
  }
});
