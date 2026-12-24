import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { freshStart } from '../src/main/freshStart';

const fixtures = [
  'IndexedDB/file__0.indexeddb.leveldb/000003.ldb',
  'IndexedDB.old/file__0.indexeddb.leveldb/000004.ldb',
  'Local Storage/leveldb/000002.log',
  'Session Storage/000001.log',
  'Network/Cookies',
  'Cache/Cache_Data/index',
  'config.json',
  'instances/world.dat',
];
function fixture(t: { after(fn: () => void): void }): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fresh-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  for (const [i, name] of fixtures.entries()) {
    const file = path.join(dir,name);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, Buffer.from([i,0,255,42]));
  }
  return dir;
}
function assertStores(dir: string): void {
  for (const [i, name] of fixtures.entries()) {
    assert.deepEqual(fs.readFileSync(path.join(dir,name)), Buffer.from([i,0,255,42]), name);
  }
  assert.equal(fs.readdirSync(dir).filter(n => n.startsWith('.last-build-')).length, 0);
}

test('build marker never changes Firebase IndexedDB, Local Storage, caches, settings or worlds', t => {
  const dir = fixture(t);
  const marker = path.join(dir,'last-build');
  // Existing marker from a prior release uses the same legacy format.
  fs.writeFileSync(marker,'1.17.77 old');
  assert.equal(freshStart(dir,'1.17.78 new'), 'recorded');
  assert.equal(fs.readFileSync(marker,'utf8'),'1.17.78 new');
  assertStores(dir);
  const stat = fs.statSync(marker);
  assert.equal(freshStart(dir,'1.17.78 new'), 'same');
  assert.equal(fs.statSync(marker).mtimeMs,stat.mtimeMs);
  assertStores(dir);
  assert.equal(freshStart(dir,'1.17.79 later'),'recorded');
  assertStores(dir);
});

test('missing or malformed marker is repaired without touching any store',t => {
  const dir=fixture(t),marker=path.join(dir,'last-build');
  assert.equal(freshStart(dir,'1.17.78 a'),'recorded');
  fs.writeFileSync(marker,Buffer.from([255,254,0,128]));
  assert.equal(freshStart(dir,'1.17.79 b'),'recorded');
  assert.equal(fs.readFileSync(marker,'utf8'),'1.17.79 b');
  assertStores(dir);
  fs.writeFileSync(marker,'x'.repeat(5000));
  assert.equal(freshStart(dir,'1.17.80 c'),'recorded');
  assertStores(dir);
});

test('malformed marker path cannot block launch or cause removal of data',t => {
  const dir=fixture(t),marker=path.join(dir,'last-build');
  fs.mkdirSync(marker);fs.writeFileSync(path.join(marker,'important'),'keep');
  assert.equal(freshStart(dir,'1.17.78 a'),'failed');
  assert.equal(fs.readFileSync(path.join(marker,'important'),'utf8'),'keep');
  assertStores(dir);
  assert.equal(freshStart(dir,''),'failed');
  assert.equal(freshStart(dir,'x'.repeat(5000)),'failed');
  assertStores(dir);
});

test('symlink marker is neither followed nor removed',t => {
  const dir=fixture(t),marker=path.join(dir,'last-build'),target=path.join(dir,'config.json');
  try { fs.symlinkSync(target,marker,'file'); }
  catch (e) {
    if (['EPERM','EACCES','ENOTSUP'].includes((e as NodeJS.ErrnoException).code ?? '')) {
      t.skip('Symlink creation unavailable on this platform');
      return;
    }
    throw e;
  }
  assert.equal(freshStart(dir,'1.17.78 a'),'failed');
  assert.equal(fs.lstatSync(marker).isSymbolicLink(),true);
  assertStores(dir);
});

test('explicit logout storage absence remains absent on later update; never restore legacy data',t => {
  const dir=fixture(t);
  fs.rmSync(path.join(dir,'IndexedDB'),{recursive:true});
  fs.rmSync(path.join(dir,'Local Storage'),{recursive:true});
  assert.equal(freshStart(dir,'1.17.78 a'),'recorded');
  assert.equal(fs.existsSync(path.join(dir,'IndexedDB')),false);
  assert.equal(fs.existsSync(path.join(dir,'Local Storage')),false);
  assert.equal(fs.existsSync(path.join(dir,'IndexedDB.old/file__0.indexeddb.leveldb/000004.ldb')),true);
});
