import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { freshStart } from '../src/main/freshStart';

test('после обновления удаляется только IndexedDB, один раз', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fresh-'));
  const db = path.join(dir, 'IndexedDB');
  const world = path.join(dir, 'instances', 'world.dat');
  fs.mkdirSync(db);
  fs.mkdirSync(path.dirname(world));
  fs.writeFileSync(world, 'x');

  assert.equal(freshStart(dir, '1.0.0 a'), 'cleared');
  assert.equal(fs.existsSync(db), false);
  assert.equal(fs.existsSync(world), true);

  fs.mkdirSync(db);
  assert.equal(freshStart(dir, '1.0.0 a'), 'same');
  assert.equal(fs.existsSync(db), true);
  assert.equal(freshStart(dir, '1.0.1 b'), 'cleared');
  assert.equal(fs.existsSync(db), false);
  fs.rmSync(dir, { recursive: true, force: true });
});
