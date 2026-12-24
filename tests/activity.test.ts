import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  MENU,
  buildStatus,
  describePlaying,
  joinTarget,
  nextActivity,
  parseHostPort,
  publicServer,
  parseModActivity,
  sameLan,
} from '../src/shared/activity';

test('лог: одиночный мир, сервер, мир по сети, выход', () => {
  let a = nextActivity(
    MENU,
    '[12:00:01] [Server thread/INFO]: Starting integrated minecraft server version 1.20.1',
  );
  assert.equal(a.where, 'single');
  a = nextActivity(a, '[12:05:00] [Render thread/INFO]: [CHAT] Local game hosted on port [51234]');
  assert.deepEqual([a.where, a.lanPort], ['lan', 51234]);
  a = nextActivity(a, '[12:09:00] [Server thread/INFO]: Stopping server');
  assert.equal(a.where, 'menu');
  a = nextActivity(a, '[12:10:00] [Render thread/INFO]: Connecting to play.example.com, 25565');
  assert.deepEqual([a.where, a.server], ['server', 'play.example.com']);
  a = nextActivity(a, '[12:11:00] [Render thread/INFO]: Connecting to 10.0.0.5, 25570');
  assert.equal(a.server, '10.0.0.5:25570');
});

test('лог: посторонние строки состояние не меняют', () => {
  const a = nextActivity(MENU, 'Loading mods');
  assert.equal(a, MENU);
});

test('адрес для входа проверяется', () => {
  assert.deepEqual(parseHostPort('play.example.com'), { host: 'play.example.com', port: 25565 });
  assert.deepEqual(parseHostPort('192.168.0.4:51234'), { host: '192.168.0.4', port: 51234 });
  assert.equal(parseHostPort('x y'), null);
  assert.equal(parseHostPort('host:99999'), null);
  assert.equal(parseHostPort('--server evil'), null);
  assert.equal(parseHostPort('-bad.host'), null);
});

test('присоединиться можно только на сервер или в мир по сети', () => {
  assert.equal(joinTarget({ where: 'single' }), null);
  assert.equal(joinTarget({ where: 'menu' }), null);
  assert.deepEqual(joinTarget({ where: 'server', server: 'a.b:1234' }), {
    host: 'a.b',
    port: 1234,
  });
  assert.deepEqual(joinTarget({ where: 'lan', lan: '192.168.1.2:4000' }), {
    host: '192.168.1.2',
    port: 4000,
  });
});

test('статус: приватность и содержимое', () => {
  const inst = {
    name: 'Моя',
    mcVersion: '1.20.1',
    loader: 'fabric' as const,
    loaderVersion: '0.15',
    packProject: 'abc',
  };
  assert.deepEqual(buildStatus(null, null, true), { state: 'online' });
  assert.deepEqual(buildStatus(inst, null, false), { state: 'playing' });
  const s = buildStatus(inst, { where: 'server', server: 'x.y' }, true);
  assert.equal(s['server'], 'x.y');
  assert.equal(s['pack'], 'abc');
  assert.equal(
    buildStatus(inst, { where: 'lan', lanIp: '192.168.0.2', lanPort: 5 }, true)['lan'],
    '127.0.0.1:5',
  );
  assert.match(describePlaying({ ...s, game: 'Моя' }), /Fabric 1\.20\.1 · сервер x\.y/);
});

test('одна сеть', () => {
  assert.equal(sameLan('192.168.1.5', '192.168.1.77'), true);
  assert.equal(sameLan('192.168.1.5', '192.168.2.5'), false);
});

test('private IPs are not transmitted to friends', () => {
  for (const host of [
    '127.0.0.1',
    '10.0.0.5:25570',
    '169.254.2.3',
    '172.16.0.1',
    '192.168.1.1',
    '100.64.1.3',
    'foo.local',
    'localhost',
    '2130706433',
    '0x7f.0.0.1',
  ]) {
    assert.equal(publicServer(host), false, host);
    assert.equal(joinTarget({ where: 'server', server: host }), null);
  }
  assert.ok(publicServer('play.example.com:25566'));
  assert.ok(publicServer('8.8.8.8'));
});

test('mod status is authoritative but only while fresh and in this game session', () => {
  assert.deepEqual(
    parseModActivity({ at: 10000, where: 'single', world: 'Мой мир' }, 9000, 10010),
    { where: 'single', world: 'Мой мир' },
  );
  assert.deepEqual(
    parseModActivity({ at: 10000, where: 'lan', world: 'Мой мир', lanPort: 51234 }, 9000, 10010),
    { where: 'lan', world: 'Мой мир', lanPort: 51234 },
  );
  assert.equal(parseModActivity({ at: 5000, where: 'single' }, 9000, 10010), null);
  assert.equal(parseModActivity({ at: 10000, where: 'lan', lanPort: 99999 }, 9000, 10010), null);
  assert.equal(parseModActivity({ at: 10000, where: 'menu' }, 9000, 10010), MENU);
});

test('local session ID identifies the loaded world but is never published', () => {
  const session = '3ab9291e-e6ae-46c9-90dc-82a06bf7707a';
  const world = parseModActivity(
    { at: 10000, where: 'single', world: 'Один', session },
    9000,
    10010,
  );
  assert.equal(world?.session, session);
  const published = buildStatus(
    { name: 'Minecraft', mcVersion: '1.21.11', loader: 'fabric', loaderVersion: '0.20.1' },
    world,
    true,
  );
  assert.equal(published.session, undefined);
});
