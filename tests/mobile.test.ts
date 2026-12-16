import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isNewer } from '../src/mobile/version';

test('APK: сравнение версий по числам', () => {
  assert.ok(isNewer('1.14.20', '1.14.3'));
  assert.ok(isNewer('1.15.1', '1.14.99'));
  assert.ok(!isNewer('1.14.3', '1.14.3'));
  assert.ok(!isNewer('1.13.9', '1.14.0'));
});
