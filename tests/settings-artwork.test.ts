import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const names = ['account', 'game', 'appearance', 'connection', 'updates', 'admin', 'calls', 'system'];
test('settings illustrations are compact local WebP assets with transparency and consistent dimensions', () => {
  let total = 0;
  for (const name of names) {
    const file = readFileSync(`web/assets/settings-icons/${name}.webp`);
    total += file.length;
    assert.equal(file.toString('ascii', 0, 4), 'RIFF');
    assert.equal(file.toString('ascii', 8, 12), 'WEBP');
    assert.equal(file.toString('ascii', 12, 16), 'VP8X');
    assert.ok((file[20]! & 0x10) !== 0, `${name} has alpha`);
    assert.equal(file.readUIntLE(24, 3) + 1, 96);
    assert.equal(file.readUIntLE(27, 3) + 1, 96);
    assert.ok(file.length < 10_000, name);
  }
  assert.ok(total < 50_000, 'entire illustration set below 50 KB');
});
test('Android settings hub keeps all illustrated category navigation', () => {
  const component = readFileSync('src/renderer/components/SettingsArtwork.tsx', 'utf8');
  for (const name of names) assert.match(component, new RegExp(`settings-icons/${name}\\.webp`));
  assert.match(component, /alt="" aria-hidden="true"/);
  const mobile = readFileSync('src/mobile/SettingsTab.tsx', 'utf8');
  for (const name of ['appearance', 'calls', 'connection', 'updates', 'admin']) assert.match(mobile, new RegExp(`<Action art="${name}"`));
  assert.match(mobile, /<SettingsArtwork name=\{page\}/);
});
