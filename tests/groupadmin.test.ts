import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_GROUP_SETTINGS,
  can,
  canInvite,
  canKick,
  parseAdmins,
  parseMissed,
  type Group,
} from '../src/renderer/social/model';

const perms = (o: Record<string, boolean>) => ({
  info: false,
  channels: false,
  delete: false,
  kick: false,
  invite: false,
  ...o,
});
const group = (over: Partial<Group> = {}): Group => ({
  id: 'g',
  name: 'G',
  owner: 'o',
  admins: [
    { uid: 'a', title: '', perms: perms({ kick: true, invite: true }) },
    { uid: 'b', title: 'Помощник', perms: perms({}) },
  ],
  settings: DEFAULT_GROUP_SETTINGS,
  channels: [],
  members: [],
  voice: {},
  ...over,
});

test('права: владелец всё, админ только включённое', () => {
  const g = group();
  assert.equal(can(g, 'o', 'info'), true);
  assert.equal(can(g, 'a', 'kick'), true);
  assert.equal(can(g, 'a', 'channels'), false);
  assert.equal(can(g, 'x', 'kick'), false);
  assert.equal(can(g, null, 'kick'), false);
});

test('исключение: админ не трогает владельца и других админов', () => {
  const g = group();
  assert.equal(canKick(g, 'o', 'a'), true);
  assert.equal(canKick(g, 'a', 'm'), true);
  assert.equal(canKick(g, 'a', 'b'), false);
  assert.equal(canKick(g, 'a', 'o'), false);
  assert.equal(canKick(g, 'b', 'm'), false);
  assert.equal(canKick(g, 'o', 'o'), false);
});

test('приглашения зависят от настройки группы', () => {
  assert.equal(canInvite(group(), 'm'), true);
  const closed = group({ settings: { membersInvite: false, membersSend: true } });
  assert.equal(canInvite(closed, 'm'), false);
  assert.equal(canInvite(closed, 'a'), true);
});

test('разбор админов и пропущенных звонков', () => {
  const a = parseAdmins({ u1: { info: true, title: 'Босс' }, u2: {} });
  assert.equal(a[0]!.perms.info, true);
  assert.equal(a[0]!.perms.kick, false);
  assert.equal(a[0]!.title, 'Босс');
  const m = parseMissed({ x: { name: 'X', at: 5 }, y: { name: 'Y', at: 9 } });
  assert.deepEqual(
    m.map((c) => c.from),
    ['y', 'x'],
  );
});
