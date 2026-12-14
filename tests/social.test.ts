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
