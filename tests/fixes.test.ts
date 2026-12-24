import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { lineSplitter } from '../src/main/lines';
import { neoForgePrefix } from '../src/main/neoforge';
import { sharedTasks } from '../src/main/shared-task';
import { dropManagedMods } from '../src/main/managed-mods';
import { writeFileAtomic } from '../src/main/atomic';

test('строки лога склеиваются из кусков, буквы не рвутся', () => {
  const got: string[] = [];
  const s = lineSplitter((l) => got.push(l));
  const bytes = Buffer.from('мир\r\nсервер\nхвост');
  for (const b of bytes) s.push(Buffer.from([b]));
  s.end();
  assert.deepEqual(got, ['мир', 'сервер', 'хвост']);
});

test('начало номера NeoForge', () => {
  assert.equal(neoForgePrefix('1.21'), '21.0.');
  assert.equal(neoForgePrefix('1.21.1'), '21.1.');
  assert.equal(neoForgePrefix('26.1'), '26.1.0.');
  assert.equal(neoForgePrefix('26.1.2'), '26.1.2.');
});

test('вторая установка ждёт первую, после ошибки можно повторить', async () => {
  const tasks = sharedTasks<[string], number>();
  let starts = 0;
  const seen: string[] = [];
  const start = async (report: (m: string) => void): Promise<number> => {
    starts++;
    await Promise.resolve();
    report('идёт');
    return starts;
  };
  const a = tasks.run('x', (m) => seen.push(`a ${m}`), start);
  const b = tasks.run('x', (m) => seen.push(`b ${m}`), start);
  assert.deepEqual(await Promise.all([a, b]), [1, 1]);
  assert.deepEqual(seen, ['a идёт', 'b идёт']);
  await assert.rejects(
    tasks.run(
      'x',
      () => undefined,
      () => Promise.reject(new Error('нет')),
    ),
  );
  assert.equal(tasks.has('x'), false);
});

test('после смены версии убираются только свои моды; запись атомарна', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'timor-'));
  const mods = path.join(dir, 'mods');
  fs.mkdirSync(mods);
  for (const n of [
    'mcwifipnp-1.jar',
    'CustomSkinLoader_2.jar',
    'sodium.jar',
    'mcwifipnp.jar.disabled',
  ]) {
    fs.writeFileSync(path.join(mods, n), 'x');
  }
  dropManagedMods(dir);
  assert.deepEqual(fs.readdirSync(mods).sort(), ['mcwifipnp-1.jar', 'mcwifipnp.jar.disabled', 'sodium.jar']);
  writeFileAtomic(path.join(dir, 'a.json'), '1');
  writeFileAtomic(path.join(dir, 'a.json'), '2');
  assert.equal(fs.readFileSync(path.join(dir, 'a.json'), 'utf8'), '2');
  assert.deepEqual(fs.readdirSync(dir).sort(), ['a.json', 'mods']);
  fs.rmSync(dir, { recursive: true, force: true });
});
