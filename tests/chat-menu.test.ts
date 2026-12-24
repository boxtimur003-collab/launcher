import { test } from 'node:test';
import assert from 'node:assert/strict';
import { menuPosition, canForwardText, conversationVisible } from '../src/shared/contextMenu';
test('menu fits viewport corners', () => {
  assert.deepEqual(menuPosition(970, 630, 260, 300, 980, 640), { left: 712, top: 332 });
  assert.deepEqual(menuPosition(-10, -5, 260, 300, 980, 640), { left: 8, top: 8 });
});
test('forward permits text but refuses media pointers and private room invite', () => {
  assert.equal(canForwardText('Привет'), true);
  assert.equal(canForwardText('[[file:123:media:image.webp]]'), false);
  assert.equal(canForwardText('invite\nhttps://timurcall.web.app/watch.html#abc~token'), false);
});
test('conversation key isolates account and chat', () => {
  assert.equal(conversationVisible('me/chat1', 'me/chat2'), false);
  assert.equal(conversationVisible('me/chat1', 'other/chat1'), false);
  assert.equal(conversationVisible('me/chat1', 'me/chat1'), true);
  assert.equal(conversationVisible('', ''), false);
});
