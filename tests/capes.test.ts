import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseCapePng, pickCape } from '../src/main/skins-core';

function png(w: number, h: number): string {
  const b = Buffer.alloc(40);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(b, 0);
  b.writeUInt32BE(13, 8);
  b.write('IHDR', 12, 'latin1');
  b.writeUInt32BE(w, 16);
  b.writeUInt32BE(h, 20);
  return b.toString('base64');
}

test('плащ: подходит только 64×32', () => {
  assert.ok(parseCapePng(png(64, 32)));
  assert.equal(parseCapePng(png(64, 64)), null);
  assert.equal(parseCapePng('мусор'), null);
});

test('плащ: у создателя свой, у остальных общий', () => {
  const capes = { all: { png: png(64, 32) }, owner: { nick: 'Boss_1', png: png(64, 32) } };
  assert.ok(pickCape(capes, 'boss_1'));
  assert.ok(pickCape(capes, 'someone'));
  assert.equal(pickCape({ owner: capes.owner }, 'someone'), null);
  assert.equal(pickCape(null, 'someone'), null);
});
