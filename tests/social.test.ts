import { test } from 'node:test';
import assert from 'node:assert/strict';
import { friendshipId, toFriendship } from '../src/renderer/social/model';

test('дружба: общий ID и направление заявки', () => {
  assert.equal(friendshipId('b', 'a'), friendshipId('a', 'b'));
  const data = { users: ['a', 'b'], from: 'a', status: 'pending', names: { a: 'A', b: 'B' } };
  assert.equal(toFriendship('a_b', data, 'a').state, 'outgoing');
  assert.equal(toFriendship('a_b', data, 'b').state, 'incoming');
  assert.equal(toFriendship('a_b', data, 'b').name, 'A');
});

import {
  cleanMessage,
  isUnread,
  sortMessages,
  MAX_MESSAGE,
  type ChatMessage,
} from '../src/renderer/social/model';

const msg = (id: string, from: string, at: number): ChatMessage => ({
  id,
  from,
  text: id,
  at,
  pending: false,
});

test('чат: текст обрезается и пустой не отправляется', () => {
  assert.equal(cleanMessage('   '), '');
  assert.equal(cleanMessage('  привет '), 'привет');
  assert.equal(cleanMessage('a'.repeat(MAX_MESSAGE + 50)).length, MAX_MESSAGE);
});

test('чат: непрочитанным считается только новое сообщение друга', () => {
  assert.equal(isUnread(undefined, 'me', 0), false);
  assert.equal(isUnread(msg('1', 'friend', 100), 'me', 50), true);
  assert.equal(isUnread(msg('1', 'friend', 100), 'me', 100), false);
  assert.equal(isUnread(msg('1', 'me', 100), 'me', 0), false);
});

test('чат: порядок сообщений по времени', () => {
  const sorted = sortMessages([msg('c', 'a', 30), msg('b', 'a', 10), msg('a', 'a', 10)]);
  assert.deepEqual(
    sorted.map((m) => m.id),
    ['a', 'b', 'c'],
  );
});

import {
  cleanName,
  isInitiator,
  parseChannels,
  parseMessages,
  parseVoice,
} from '../src/renderer/social/model';

test('голос: предложение отправляет тот, кто вошёл позже, ровно один из двоих', () => {
  assert.equal(isInitiator(200, 'b', 100, 'a'), true);
  assert.equal(isInitiator(100, 'a', 200, 'b'), false);
  // одинаковое время — решает ID, но тоже ровно один
  assert.notEqual(isInitiator(100, 'a', 100, 'b'), isInitiator(100, 'b', 100, 'a'));
});

test('группы: названия чистятся', () => {
  assert.equal(cleanName('  мои   друзья ', 32), 'мои друзья');
  assert.equal(cleanName('x'.repeat(50), 32).length, 32);
});

test('группы: каналы, голос и сообщения читаются из базы', () => {
  assert.deepEqual(
    parseChannels({
      b: { name: 'Голос', type: 'voice' },
      a: { name: 'общий', type: 'text' },
      c: { name: 'x', type: 'bad' },
    }),
    [
      { id: 'a', name: 'общий', type: 'text' },
      { id: 'b', name: 'Голос', type: 'voice' },
    ],
  );
  assert.deepEqual(parseChannels(null), []);
  const v = parseVoice({ c1: { u2: { name: 'B', at: 20 }, u1: { name: 'A', at: 10 } }, c2: null });
  assert.deepEqual(
    v['c1']!.map((m) => m.uid),
    ['u1', 'u2'],
  );
  assert.equal(v['c2'], undefined);
  const m = parseMessages({
    '-b': { from: 'u', text: 'два', at: 2 },
    '-a': { from: 'u', text: 'раз', at: 1 },
  });
  assert.deepEqual(
    m.map((x) => x.text),
    ['раз', 'два'],
  );
});

import { normalizeDevices, resolveDevice } from '../src/renderer/social/model';

test('устройства: дубли и «default» убираются, подписи подставляются', () => {
  const list = [
    { deviceId: 'default', label: 'Default', kind: 'audioinput' },
    { deviceId: 'a', label: 'USB Mic', kind: 'audioinput' },
    { deviceId: 'a', label: 'USB Mic', kind: 'audioinput' },
    { deviceId: 'b', label: '', kind: 'audioinput' },
    { deviceId: 'c', label: 'Колонки', kind: 'audiooutput' },
    { deviceId: '', label: '', kind: 'audioinput' },
  ];
  const mics = normalizeDevices(list, 'audioinput');
  assert.deepEqual(
    mics.map((m) => m.label),
    ['USB Mic', 'Микрофон 2'],
  );
  assert.equal(normalizeDevices(list, 'audiooutput').length, 1);
  assert.equal(resolveDevice('a', mics), 'a');
  assert.equal(resolveDevice('gone', mics), '');
});
