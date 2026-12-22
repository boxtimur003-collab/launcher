import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { transferSettings } from '../src/main/transfer';
import { exportMrpack } from '../src/main/share';
import { openMrpack, overrideEntries } from '../src/main/mrpackParse';

const tmp = (): string => fs.mkdtempSync(path.join(os.tmpdir(), 'tr-'));
const none = { controls: false, game: false, packs: false, servers: false };

test('transfer: только управление, остальное в сборке не меняется', async () => {
  const a = tmp(), b = tmp();
  fs.writeFileSync(path.join(a, 'options.txt'), 'version:3955\nkey_key.jump:key.keyboard.j\nfov:1.0\nlastServer:x\n');
  fs.writeFileSync(path.join(b, 'options.txt'), 'version:3955\nfov:0.0\n');
  await transferSettings({ dir: a, mcVersion: '1.21' }, { dir: b, mcVersion: '1.21' }, { ...none, controls: true });
  const out = fs.readFileSync(path.join(b, 'options.txt'), 'utf8');
  assert.match(out, /key_key\.jump:key\.keyboard\.j/);
  assert.match(out, /fov:0\.0/);
  assert.doesNotMatch(out, /lastServer/);
  assert.ok(fs.existsSync(path.join(b, 'timor-backups')));
});

test('transfer: ресурспак заменяется версией под игру и остаётся включённым', async () => {
  const a = tmp(), b = tmp();
  fs.mkdirSync(path.join(a, 'resourcepacks'));
  fs.writeFileSync(path.join(a, 'resourcepacks', 'Old.zip'), 'x');
  fs.writeFileSync(path.join(a, 'options.txt'), 'version:3465\nresourcePacks:["vanilla","file/Old.zip"]\n');
  await transferSettings({ dir: a, mcVersion: '1.20.1' }, { dir: b, mcVersion: '1.21' }, { ...none, packs: true }, async () => 'New.zip');
  assert.match(fs.readFileSync(path.join(b, 'options.txt'), 'utf8'), /resourcePacks:\["vanilla","file\/New\.zip"\]/);
  assert.equal(fs.existsSync(path.join(b, 'resourcepacks', 'Old.zip')), false);
});

test('transfer: числовые клавиши не пишутся в существующие новые настройки', async () => {
  const a = tmp(), b = tmp();
  fs.writeFileSync(path.join(a, 'options.txt'), 'key_key.jump:57\n');
  fs.writeFileSync(path.join(b, 'options.txt'), 'version:3955\nfov:0.0\n');
  const r = await transferSettings({ dir: a, mcVersion: '1.12.2' }, { dir: b, mcVersion: '1.21' }, { ...none, controls: true });
  assert.equal(r.warnings.length, 1);
  assert.doesNotMatch(fs.readFileSync(path.join(b, 'options.txt'), 'utf8'), /57/);
});

test('share: файл открывается импортом, миры не попадают', async () => {
  const dir = tmp(), out = path.join(tmp(), 'p.mrpack');
  for (const f of ['mods/own.jar', 'config/a.toml', 'saves/w/level.dat']) {
    fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true });
    fs.writeFileSync(path.join(dir, f), f);
  }
  const inst = { name: 'Моя', mcVersion: '1.21', loader: 'fabric', loaderVersion: '0.16.0' } as never;
  await exportMrpack(inst, dir, out, async () => ({}));
  const pack = openMrpack(out);
  assert.equal(pack.loader, 'fabric');
  assert.deepEqual(overrideEntries(pack.zip).map((e) => e.entry.entryName).sort(), ['overrides/config/a.toml', 'overrides/mods/own.jar']);
});
