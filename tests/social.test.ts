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
