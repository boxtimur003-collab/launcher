import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isEmojiMessage, recordDrag, releaseRecording, switchRecordingKind, RECORD_HOLD_MS } from '../src/shared/chatInteraction';
import { parseMobileAppearance } from '../src/shared/mobileAppearance';

test('single and chained emoji messages use transparent sticker-style bubbles', () => {
  for (const text of ['😀', '👍🏽', '👨‍👩‍👧‍👦', '🇷🇺', '1️⃣', '👍 ❤️ 😂']) assert.equal(isEmojiMessage(text), true, text);
  for (const text of ['', 'супер 👍', '😀😀😀😀', 'abc', '123']) assert.equal(isEmojiMessage(text), false, text);
});

test('recording gesture: tap alternates mode, hold/release sends, upward lock keeps recording, left cancels', () => {
  assert.ok(RECORD_HOLD_MS >= 200);
  assert.equal(switchRecordingKind('voice'), 'circle');
  assert.equal(switchRecordingKind('circle'), 'voice');
  assert.equal(releaseRecording(false, false), 'toggle');
  assert.equal(releaseRecording(true, false), 'send');
  assert.equal(releaseRecording(true, true), 'keep');
  assert.equal(releaseRecording(false, true), 'cancel');
  assert.equal(recordDrag(10, 65), 'lock');
  assert.equal(recordDrag(81, 10), 'cancel');
  assert.equal(recordDrag(81, 70), 'cancel');
  assert.equal(recordDrag(15, 15), 'hold');
});

test('Android appearance validates desktop-compatible style, theme and accent', () => {
  assert.deepEqual(parseMobileAppearance({ style: 'glass', theme: 'light', accent: 'blue' }), { style: 'glass', theme: 'light', accent: 'blue', motion: true, scene: true });
  assert.deepEqual(parseMobileAppearance({ style: 'invalid', theme: 'auto', accent: 'pink' }), { style: 'classic', theme: 'dark', accent: 'green', motion: true, scene: true });
  assert.deepEqual(parseMobileAppearance({style: 'bubbles',theme:'light',accent:'amber',motion:false}), {style:'bubbles',theme:'light',accent:'amber',motion:false,scene:true});
  assert.equal(parseMobileAppearance({ scene: false }).scene, false);
  assert.deepEqual(parseMobileAppearance(null), { style: 'classic', theme: 'dark', accent: 'green', motion: true, scene: true });
});
