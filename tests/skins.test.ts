import assert from 'node:assert/strict';
import test from 'node:test';
import zlib from 'node:zlib';
import { nearestLower, parseMc, parseSkinPng } from '../src/main/skins-core';

function png(w: number, h: number): string {
  const crc = (b: Buffer): number => {
    let c = ~0;
    for (const x of b) {
      c ^= x;
      for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
    }
    return ~c >>> 0;
  };
  const chunk = (type: string, data: Buffer): Buffer => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type), data]);
    const c = Buffer.alloc(4);
    c.writeUInt32BE(crc(td));
    return Buffer.concat([len, td, c]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const raw = Buffer.alloc(1);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]).toString('base64');
}

test('скин: принимается только PNG 64×64 или 64×32', () => {
  assert.ok(parseSkinPng(png(64, 64)));
  assert.ok(parseSkinPng(png(64, 32)));
  assert.equal(parseSkinPng(png(30000, 30000)), null);
  assert.equal(parseSkinPng(png(128, 128)), null);
  assert.equal(parseSkinPng('не png'), null);
  assert.equal(parseSkinPng(undefined), null);
  assert.equal(parseSkinPng(Buffer.from('GIF89a'.repeat(20)).toString('base64')), null);
});

test('заголовок PNG в правилах базы совпадает с настоящим PNG', () => {
  const rules = JSON.parse(
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    require('node:fs').readFileSync('firebase/database.rules.json', 'utf8'),
  ) as { rules: { skins: { $name: { png: { '.validate': string } } } } };
  const v = rules.rules.skins.$name.png['.validate'];
  for (const h of [64, 32]) {
    const head = png(64, h).slice(0, 32);
    assert.ok(v.includes(head), `в правилах нет заголовка 64×${h}`);
  }
});

test('мод скинов: ближайшая прошлая версия в том же поколении', () => {
  assert.deepEqual(parseMc('1.21.4'), [1, 21, 4]);
  assert.equal(parseMc('24w14a'), null);
  const have = ['1.21.1', '1.21.8', '1.20.6', '26.3', '26.1'];
  assert.equal(nearestLower('1.21.9', have), '1.21.8');
  assert.equal(nearestLower('1.21.4', have), '1.21.1');
  assert.equal(nearestLower('26.4', have), '26.3');
  assert.equal(nearestLower('1.19.4', have), null);
  assert.equal(nearestLower('1.20.2', ['1.21.1']), null);
});
