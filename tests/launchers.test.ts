import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { isLauncherFile, scanLauncher } from '../src/main/launchers';

function put(root: string, rel: string, data = ''): void {
  const file = path.join(root, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, data);
}

test('находит общую .minecraft и отдельные сборки с версией и загрузчиком', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mc-'));
  put(root, 'servers.dat');
  put(root, 'saves/W/level.dat');
  put(root, 'versions/Pack/mods/a.jar');
  put(
    root,
    'versions/Pack/Pack.json',
    JSON.stringify({
      inheritsFrom: '1.20.1',
      libraries: [{ name: 'net.minecraftforge:fmlloader:1.20.1-47.2.0' }],
    }),
  );
  put(root, 'home/fab/mods/b.jar');
  put(root, 'home/fab/logs/latest.log', 'Loading Minecraft 1.21.11 with Fabric Loader 0.18.1');
  const found = scanLauncher(root);
  const by = (n: string) => found.find((f) => f.name === n);
  assert.equal(found.length, 3);
  assert.deepEqual(
    [by('Pack')?.mcVersion, by('Pack')?.loader, by('Pack')?.loaderVersion],
    ['1.20.1', 'forge', '47.2.0'],
  );
  assert.deepEqual(
    [by('fab')?.mcVersion, by('fab')?.loader, by('fab')?.loaderVersion],
    ['1.21.11', 'fabric', '0.18.1'],
  );
});

test('служебные файлы и токены лаунчера не переносятся', () => {
  for (const n of ['launcher_accounts.json', 'versions', 'TLauncher.exe', 'x_token.dat']) {
    assert.ok(isLauncherFile('.minecraft', n), n);
  }
  for (const n of ['saves', 'servers.dat', 'options.txt', 'mods', 'XaeroWaypoints']) {
    assert.ok(!isLauncherFile('.minecraft', n), n);
  }
});
