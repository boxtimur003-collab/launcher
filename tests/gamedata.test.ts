import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import {
  addServer,
  adoptPlayerData,
  listServers,
  removeServer,
  transferGameData,
} from '../src/main/gamedata';
import { parseNbt, writeNbt, type Tag } from '../src/main/nbt';

const tmp = (): string => fs.mkdtempSync(path.join(os.tmpdir(), 'timor-'));
function put(root: string, rel: string, data: string | Buffer, time?: number): void {
  const file = path.join(root, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, data);
  if (time) fs.utimesSync(file, time, time);
}
const read = (root: string, rel: string): string => fs.readFileSync(path.join(root, rel), 'utf8');

test('перенос копирует серверы, миры и карты, но не логи', async () => {
  const src = tmp();
  const dest = tmp();
  put(src, 'servers.dat', 'S');
  put(src, 'saves/World/level.dat', 'L');
  put(src, 'saves/World/session.lock', 'x');
  put(src, 'XaeroWaypoints/a.txt', 'w');
  put(src, 'logs/latest.log', 'log');
  const r = await transferGameData(src, dest);
  assert.equal(r.errors.length, 0);
  assert.equal(r.copied, 3);
  assert.equal(read(dest, 'XaeroWaypoints/a.txt'), 'w');
  assert.ok(!fs.existsSync(path.join(dest, 'logs')));
  assert.ok(!fs.existsSync(path.join(dest, 'saves/World/session.lock')));
});

test('повторный перенос: новый мир из Prism заменяет старый с резервной копией', async () => {
  const src = tmp();
  const dest = tmp();
  put(src, 'saves/A/level.dat', 'prism-new', 2_000_000);
  put(dest, 'saves/A/level.dat', 'ours-old', 1_000_000);
  put(src, 'saves/B/level.dat', 'prism-old', 1_000_000);
  put(dest, 'saves/B/level.dat', 'ours-new', 2_000_000);
  await transferGameData(src, dest);
  assert.equal(read(dest, 'saves/A/level.dat'), 'prism-new');
  assert.equal(read(dest, 'saves/B/level.dat'), 'ours-new');
  const [tag] = fs.readdirSync(path.join(dest, 'timor-backups'));
  assert.equal(read(dest, `timor-backups/${tag}/saves/A/level.dat`), 'ours-old');
});

test('servers.dat: чтение, добавление, удаление', () => {
  const dir = tmp();
  addServer(dir, 'Мой', 'play.example.com');
  addServer(dir, '', 'two.example.com:25566');
  assert.deepEqual(listServers(dir), [
    { name: 'Мой', address: 'play.example.com' },
    { name: 'two.example.com:25566', address: 'two.example.com:25566' },
  ]);
  removeServer(dir, 0);
  assert.equal(listServers(dir).length, 1);
});

test('NBT: запись после чтения даёт те же байты', () => {
  const root = new Map<string, Tag>([
    ['b', { type: 1, value: -1 }],
    ['l', { type: 4, value: -5n }],
    ['f', { type: 5, value: 0.5 }],
    ['ints', { type: 11, value: [1, -2] }],
    ['list', { type: 9, itemType: 8, value: [{ type: 8, value: 'x' }] }],
  ]);
  const a = writeNbt(root);
  assert.deepEqual(writeNbt(parseNbt(a)), a);
});

test('прогресс хозяина мира копируется под offline-UUID без перезаписи', () => {
  const game = tmp();
  const owner = '00000001-0000-0002-0000-000300000004';
  const me = 'aaaaaaaa-0000-0000-0000-000000000000';
  const level = writeNbt(
    new Map<string, Tag>([
      [
        'Data',
        {
          type: 10,
          value: new Map<string, Tag>([
            [
              'Player',
              { type: 10, value: new Map([['UUID', { type: 11, value: [1, 2, 3, 4] } as Tag]]) },
            ],
          ]),
        },
      ],
    ]),
  );
  put(game, 'saves/W/level.dat', zlib.gzipSync(level));
  put(game, `saves/W/playerdata/${owner}.dat`, 'inv');
  put(game, `saves/W/advancements/${owner}.json`, 'adv');
  assert.equal(adoptPlayerData(game, me), 2);
  assert.equal(read(game, `saves/W/playerdata/${me}.dat`), 'inv');
  assert.equal(adoptPlayerData(game, me), 0);
});
