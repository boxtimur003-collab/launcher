import test from 'node:test';
import assert from 'node:assert/strict';
import { canAskToOpen, isFresh, parseInvites, INVITE_TTL_MS } from '../src/shared/invite';
import { normalizeDevices, resolveDevice } from '../src/renderer/social/model';

test('parseInvites: берёт только корректные записи и сортирует по времени', () => {
  const list = parseInvites({
    b: { name: 'Боб', kind: 'open', at: 20 },
    a: { name: 'Аня', kind: 'ask', at: 10 },
    bad1: { name: '', kind: 'ask', at: 1 },
    bad2: { name: 'X', kind: 'hack', at: 1 },
    bad3: null,
  });
  assert.deepEqual(
    list.map((i) => [i.from, i.kind]),
    [
      ['a', 'ask'],
      ['b', 'open'],
    ],
  );
  assert.deepEqual(parseInvites(null), []);
});

test('canAskToOpen: только для играющего вне сервера и вне открытого мира', () => {
  assert.equal(canAskToOpen(undefined), false);
  assert.equal(canAskToOpen({ state: 'online' }), false);
  assert.equal(canAskToOpen({ state: 'playing' }), false);
  assert.equal(canAskToOpen({ state: 'playing', where: 'single' }), true);
  assert.equal(canAskToOpen({ state: 'playing', where: 'menu' }), false);
  assert.equal(canAskToOpen({ state: 'playing', where: 'server', server: 'a.b' }), false);
  assert.equal(canAskToOpen({ state: 'playing', where: 'lan', lan: '1.2.3.4:5' }), false);
});

test('isFresh: старое приглашение считается забытым', () => {
  const now = 1_000_000;
  assert.equal(isFresh({ from: 'a', name: 'A', kind: 'ask', at: now - 1000 }, now), true);
  assert.equal(
    isFresh({ from: 'a', name: 'A', kind: 'ask', at: now - INVITE_TTL_MS - 1 }, now),
    false,
  );
  // время ещё не проставил сервер
  assert.equal(isFresh({ from: 'a', name: 'A', kind: 'ask', at: 0 }, now), true);
});

test('камеры: список без дублей и пустых id, безымянные получают подпись', () => {
  const cams = normalizeDevices(
    [
      { deviceId: 'c1', label: 'HD Webcam', kind: 'videoinput' },
      { deviceId: 'c1', label: 'HD Webcam', kind: 'videoinput' },
      { deviceId: '', label: '', kind: 'videoinput' },
      { deviceId: 'c2', label: '', kind: 'videoinput' },
      { deviceId: 'm1', label: 'Mic', kind: 'audioinput' },
    ],
    'videoinput',
  );
  assert.deepEqual(cams, [
    { id: 'c1', label: 'HD Webcam' },
    { id: 'c2', label: 'Камера 2' },
  ]);
  assert.equal(resolveDevice('c2', cams), 'c2');
  assert.equal(resolveDevice('gone', cams), '');
});
