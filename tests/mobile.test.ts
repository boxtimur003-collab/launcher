import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isNewer } from '../src/mobile/version';
import { clockText } from '../src/mobile/clock';

test('APK: сравнение версий по числам', () => {
  assert.ok(isNewer('1.14.20', '1.14.3'));
  assert.ok(isNewer('1.15.1', '1.14.99'));
  assert.ok(!isNewer('1.14.3', '1.14.3'));
  assert.ok(!isNewer('1.13.9', '1.14.0'));
});

test('экран звонка: время разговора', () => {
  assert.equal(clockText(0), '00:00');
  assert.equal(clockText(65), '01:05');
  assert.equal(clockText(3599), '59:59');
  assert.equal(clockText(3665), '1:01:05');
  assert.equal(clockText(-4), '00:00');
});
