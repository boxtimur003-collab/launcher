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

test('плащ: свой из скина, у создателя ещё прежний личный, общего нет', () => {
  const legacy = { owner: { nick: 'Boss_1', png: png(64, 32) } };
  // свой плащ игрока
  assert.ok(pickCape(png(64, 32), null, 'someone'));
  // прежний личный плащ создателя работает только для его ника
  assert.ok(pickCape(null, legacy, 'boss_1'));
  assert.equal(pickCape(null, legacy, 'someone'), null);
  // скин 64×64 плащом быть не может
  assert.equal(pickCape(png(64, 64), null, 'someone'), null);
  assert.equal(pickCape(null, null, 'someone'), null);
});
