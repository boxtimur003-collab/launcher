import { test } from 'node:test';
import assert from 'node:assert/strict';
import { studioLight } from '../src/shared/skinStudio';

test('studio retains visible pixel texture on every face with modest key/fill/rim', () => {
  for (const n of [
    [1, 0, 0],
    [-1, 0, 0],
    [0, 1, 0],
    [0, -1, 0],
    [0, 0, 1],
    [0, 0, -1],
  ] as [number, number, number][]) {
    const light = studioLight(n);
    assert.ok(light >= 0.74 && light <= 1.08);
  }
  assert.ok(studioLight([0, 1, 0]) > studioLight([0, -1, 0]));
  assert.ok(studioLight([0, 0, -1]) > 0.8, 'rim maintains rear visibility');
  assert.ok(studioLight([-0.52, 0.56, 0.64]) > studioLight([0.52, -0.56, -0.64]));
});
