import { test } from 'node:test';
import assert from 'node:assert/strict';
import { landscapeMode } from '../src/shared/landscapeMode';

test('live landscape: any missing opt-in or static scene preserves the old wallpaper', () => {
  for (const enabled of [false, true]) for (const scene of [false, true]) {
    if (enabled && scene) continue;
    for (const constrained of [false, true]) for (const motion of [false, true]) {
      for (const foreground of [false, true]) for (const chat of [false, true]) {
        assert.equal(landscapeMode(enabled, scene, constrained, motion, foreground, chat), 'off');
      }
    }
  }
});
test('live landscape: economy, disabled motion, background or a chat force the still image', () => {
  let moving = 0;
  for (const constrained of [false, true]) for (const motion of [false, true]) {
    for (const foreground of [false, true]) for (const chat of [false, true]) {
      const actual = landscapeMode(true, true, constrained, motion, foreground, chat);
      if (!constrained && motion && foreground && !chat) {
        assert.equal(actual, 'moving'); moving++;
      } else assert.equal(actual, 'still');
    }
  }
  assert.equal(moving, 1);
});
