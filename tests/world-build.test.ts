import test from 'node:test';
import assert from 'node:assert/strict';
import { encodeWorldBuild, readWorldBuild, sameWorldBuild } from '../src/shared/worldBuild';
import type { BuildManifest } from '../src/shared/buildManifest';
import type { PlayInfo } from '../src/shared/activity';

const manifest: BuildManifest = {
  schema: 1,
  name: 'Друг',
  mcVersion: '1.21.11',
  loader: 'fabric',
  loaderVersion: '0.19.1',
  files: [
    {
      folder: 'mods',
      filename: 'mod.jar',
      projectId: 'abc',
      versionId: 'def',
      size: 15,
      sha1: 'a'.repeat(40),
      sha512: 'b'.repeat(128),
    },
  ],
  unavailable: [],
  managed: [],
  options: { mouseSensitivity: '0.75' },
};
const world: PlayInfo = {
  mc: '1.21.11',
  loader: 'fabric',
  lv: '0.19.1',
  where: 'lan',
  world: 'Мир',
  lan: '127.0.0.1:4000',
};

test('world metadata is tied to exact active world and does not transmit options', () => {
  const raw = encodeWorldBuild(manifest, world);
  assert.deepEqual(readWorldBuild(raw, world), { ...manifest, options: {} });
  assert.equal(readWorldBuild(raw, { ...world, world: 'Другой мир' }), null);
  assert.equal(readWorldBuild(raw, { ...world, lv: '0.20.1' }), null);
  assert.equal(readWorldBuild(raw, { ...world, lan: '127.0.0.1:4001' }), null);
  assert.equal(readWorldBuild(raw, { ...world, where: 'single' }), null);
});
test('exact join only reuses identical verified artifact hashes', () => {
  assert.ok(sameWorldBuild(manifest, manifest));
  assert.ok(sameWorldBuild(manifest, { ...manifest, options: {} }));
  assert.equal(sameWorldBuild(manifest, { ...manifest, unavailable: ['unverified.jar'] }), false);
  assert.equal(sameWorldBuild(manifest, { ...manifest, files: [] }), false);
  assert.equal(
    sameWorldBuild(manifest, {
      ...manifest,
      files: [{ ...manifest.files[0]!, sha512: 'c'.repeat(128) }],
    }),
    false,
  );
});
