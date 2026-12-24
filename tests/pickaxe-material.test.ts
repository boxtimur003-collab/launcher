import assert from 'node:assert/strict';
import test from 'node:test';
import { existsSync } from 'node:fs';
import { STYLES } from '../src/shared/styles';
import { pickaxeMaterial } from '../src/shared/pickaxeMaterial';

test('all theme pickaxes use authentic materials with bundled artwork', () => {
  const materials = new Set(STYLES.map(style => pickaxeMaterial(style.id)));
  assert.deepEqual([...materials].sort(), ['diamond','gold','iron','netherite','stone','wood']);
  for(const material of materials) assert.ok(existsSync(`src/renderer/assets/pickaxes/${material}.webp`));
  for(const bad of [null, '__proto__', 'copper', '../../path', {}, 42]) assert.equal(pickaxeMaterial(bad),'gold');
});
