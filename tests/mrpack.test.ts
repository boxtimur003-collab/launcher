import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import AdmZip from 'adm-zip';
import {
  clientFiles,
  openMrpack,
  overrideEntries,
  pickDownloadUrl,
  resolveLoader,
  safeJoin,
} from '../src/main/mrpackParse';
import { readPrismGroups } from '../src/main/prismGroups';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'timor-test-'));

function pack(name: string, index: unknown, extra: Record<string, string> = {}): string {
  const zip = new AdmZip();
  if (index !== undefined) zip.addFile('modrinth.index.json', Buffer.from(JSON.stringify(index)));
  for (const [k, v] of Object.entries(extra)) zip.addFile(k, Buffer.from(v));
  const file = path.join(tmp, name);
  zip.writeZip(file);
  return file;
}

test('openMrpack: корректный Fabric-модпак', () => {
  const f = pack(
    'ok.mrpack',
    {
      formatVersion: 1,
      game: 'minecraft',
      name: 'Test',
      dependencies: { minecraft: '1.20.1', 'fabric-loader': '0.15.11' },
      files: [
        {
          path: 'mods/a.jar',
          env: { client: 'required' },
          downloads: ['https://cdn.modrinth.com/a.jar'],
        },
        { path: 'mods/server.jar', env: { client: 'unsupported' }, downloads: [] },
      ],
    },
    {
      'overrides/config/x.toml': 'a=1',
      'client-overrides/options.txt': 'b',
      'server-overrides/s.txt': 'c',
    },
  );
  const p = openMrpack(f);
  assert.equal(p.mcVersion, '1.20.1');
  assert.equal(p.loader, 'fabric');
  assert.equal(p.loaderVersion, '0.15.11');
  assert.equal(clientFiles(p.index).length, 1);
  assert.equal(overrideEntries(p.zip).length, 2);
});

test('openMrpack: ошибки читаются по-человечески', () => {
  assert.throws(
    () => openMrpack(pack('noindex.mrpack', undefined, { 'a.txt': 'x' })),
    /modrinth\.index\.json/,
  );
  assert.throws(
    () =>
      openMrpack(pack('nomc.mrpack', { formatVersion: 1, game: 'minecraft', dependencies: {} })),
    /версия Minecraft/,
  );
  assert.throws(
    () => openMrpack(pack('v2.mrpack', { formatVersion: 2, dependencies: { minecraft: '1.20' } })),
    /формата/,
  );
  const bad = path.join(tmp, 'bad.mrpack');
  fs.writeFileSync(bad, 'not a zip');
  assert.throws(() => openMrpack(bad), /повреждён|zip/);
  assert.throws(() => openMrpack(path.join(tmp, 'x.zip')), /\.mrpack/);
});

test('resolveLoader: все загрузчики и неподдерживаемые', () => {
  assert.equal(resolveLoader({ minecraft: '1.20.1', forge: '47.2.0' }).loader, 'forge');
  assert.equal(resolveLoader({ minecraft: '1.20.4', neoforge: '20.4.80' }).loader, 'neoforge');
  assert.equal(resolveLoader({ minecraft: '1.20.1', 'quilt-loader': '0.26' }).loader, 'quilt');
  assert.equal(resolveLoader({ minecraft: '1.20.1' }).loader, 'vanilla');
  assert.throws(
    () => resolveLoader({ minecraft: '1.12.2', 'legacy-fabric': '1' }),
    /неподдерживаемый/,
  );
});

test('safeJoin: блокирует выход из папки инстанса', () => {
  const base = path.join(tmp, 'inst');
  assert.equal(safeJoin(base, 'mods/a.jar'), path.join(base, 'mods', 'a.jar'));
  assert.throws(() => safeJoin(base, '../evil.jar'), /Небезопасный/);
  assert.throws(() => safeJoin(base, 'mods/../../evil.jar'), /Небезопасный/);
  assert.throws(() => safeJoin(base, '/etc/passwd'), /Небезопасный/);
  assert.throws(() => safeJoin(base, 'C:\\Windows\\x.dll'), /Небезопасный/);
  assert.throws(() => safeJoin(base, 'timor-instance.json'), /зарезервирован/);
});

test('pickDownloadUrl: только https и разрешённые хосты', () => {
  assert.equal(pickDownloadUrl(['http://cdn.modrinth.com/a', 'https://evil.com/a']), null);
  assert.equal(
    pickDownloadUrl(['https://evil.com/a', 'https://cdn.modrinth.com/a.jar']),
    'https://cdn.modrinth.com/a.jar',
  );
  assert.equal(pickDownloadUrl(undefined), null);
});

test('readPrismGroups: чтение, битый файл, отсутствие', () => {
  const dir = path.join(tmp, 'prism');
  fs.mkdirSync(dir);
  assert.deepEqual(readPrismGroups(dir).order, []);
  fs.writeFileSync(
    path.join(dir, 'instgroups.json'),
    JSON.stringify({
      formatVersion: '1',
      groups: {
        Tech: { hidden: false, instances: ['A', 'B'] },
        Друзья: { instances: ['C'] },
        Bad: {},
      },
    }),
  );
  const g = readPrismGroups(dir);
  assert.deepEqual(g.order, ['Tech', 'Друзья']);
  assert.equal(g.byInstance.get('B'), 'Tech');
  assert.equal(g.byInstance.get('C'), 'Друзья');
  fs.writeFileSync(path.join(dir, 'instgroups.json'), '{oops');
  const warns: string[] = [];
  assert.deepEqual(readPrismGroups(dir, (m) => warns.push(m)).order, []);
  assert.equal(warns.length, 1);
});
