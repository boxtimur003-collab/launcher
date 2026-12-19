import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  cleanTitle,
  isAnnounceFresh,
  isEventFresh,
  isThemeActive,
  parseOwner,
} from '../src/shared/owner';

test('владелец: кривые записи отбрасываются', () => {
  const o = parseOwner({
    uid: 'abc',
    titles: { a: 'Главный строитель', b: 5, c: '   ' },
    announce: { text: '   ', at: 1 },
    event: { kind: 'format-disk', at: 1 },
  });
  assert.equal(o.uid, 'abc');
  assert.deepEqual(o.titles, { a: 'Главный строитель' });
  assert.equal(o.announce, null);
  assert.equal(o.event, null);
});

test('владелец: нормальные объявление и событие читаются', () => {
  const o = parseOwner({
    announce: { text: 'Сервер завтра', at: 10 },
    event: { kind: 'creeper', at: 20 },
  });
  assert.deepEqual(o.announce, { text: 'Сервер завтра', at: 10 });
  assert.deepEqual(o.event, { kind: 'creeper', at: 20 });
  assert.deepEqual(parseOwner(null).titles, {});
});

test('владелец: титул чистится и режется', () => {
  assert.equal(cleanTitle('  Крипер \n  друг '), 'Крипер друг');
  assert.equal(cleanTitle('x'.repeat(100)).length, 24);
});

test('владелец: старое событие не показываем, поправка часов учитывается', () => {
  const e = { kind: 'creeper' as const, at: 1_000_000 };
  assert.equal(isEventFresh(e, 1_010_000), true);
  assert.equal(isEventFresh(e, 1_100_000), false);
  assert.equal(isEventFresh(e, 1_100_000, -80_000), true);
  assert.equal(isAnnounceFresh({ text: 'x', at: 0 }, 8 * 24 * 3_600_000), false);
});

test('владелец: стиль ника и тема читаются, мусор отбрасывается', () => {
  const o = parseOwner({
    nickStyle: { color: '#ffcc00', anim: 'rainbow' },
    theme: { style: 'matrix', until: 5_000, at: 1_000 },
  });
  assert.deepEqual(o.nickStyle, { color: '#ffcc00', anim: 'rainbow' });
  assert.deepEqual(o.theme, { style: 'matrix', until: 5_000, at: 1_000 });
  const bad = parseOwner({
    nickStyle: { color: 'red', anim: 'x' },
    theme: { style: 'evil', until: 1, at: 1 },
  });
  assert.equal(bad.nickStyle, null);
  assert.equal(bad.theme, null);
  assert.equal(parseOwner({ nickStyle: { color: '#aabbcc', anim: 'x' } }).nickStyle?.anim, 'none');
});

test('владелец: тема действует до срока', () => {
  const t = { style: 'neon' as const, until: 10_000, at: 0 };
  assert.equal(isThemeActive(t, 9_000), true);
  assert.equal(isThemeActive(t, 11_000), false);
  assert.equal(isThemeActive(t, 11_000, -5_000), true);
});

import { formatDuration, formatHours, sumSeconds } from '../src/shared/stats';

test('счётчик часов: сумма и подписи', () => {
  assert.equal(
    sumSeconds({ a: { seconds: 3600 }, b: { seconds: 1800 }, c: { seconds: -5 }, d: {} }),
    5400,
  );
  assert.equal(formatHours(5400), '1,5 ч');
  assert.equal(formatHours(7200), '2 ч');
  assert.equal(formatHours(90), '1 мин');
  assert.equal(formatDuration(95 * 60_000), '1 ч 35 мин');
});
