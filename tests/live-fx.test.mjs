import test from 'node:test';
import assert from 'node:assert/strict';
import {
  bubblePop, hitBubble, isFreePointerTarget, moveParticle, particleCount,
  particleDpr, particleOutside, spawnParticle,
} from '../web/assets/live-fx.mjs';
const rnd = () => .5;

test('seasonal particles drift down; bubbles rise; all have bounded sizes', () => {
  for (const kind of ['snow', 'leaves', 'petals', 'bubbles']) {
    const p = spawnParticle(kind, 360, 800, true, rnd);
    const y = p.y;
    moveParticle(p, .25);
    assert.ok(kind === 'bubbles' ? p.y < y : p.y > y);
    assert.ok(p.size > 3 && p.size < 45);
    assert.equal(particleOutside(p, 360, 800), false);
    assert.ok(particleCount(kind, 360, 800) > 0);
    assert.ok(particleCount(kind, 3840, 2160) <= 78);
  }
  const p = spawnParticle('snow', 360, 800, false, rnd);
  assert.ok(p.y < 0);
  p.y = 900;
  assert.equal(particleOutside(p, 360, 800), true);
  const b = spawnParticle('bubbles', 360, 800, false, rnd);
  assert.ok(b.y > 800);
  b.y = -200;
  assert.equal(particleOutside(b, 360, 800), true);
});

test('bubble pop is tied to actual hit, not a random click', () => {
  const b = spawnParticle('bubbles', 360, 800, true, rnd);
  const b2 = { ...b, x: b.x + b.size / 2 };
  assert.equal(hitBubble([b, b2], b.x, b.y), 0);
  assert.equal(hitBubble([b, b2], b2.x, b2.y), 1);
  assert.equal(hitBubble([b], b.x + b.size * 2, b.y), -1);
  const p = bubblePop(b, rnd);
  assert.equal(p.x, b.x);
  assert.equal(p.elapsed, 0);
  assert.equal(p.drops.length, 10);
});

test('canvas is non-interactive over controls and backing store is bounded', () => {
  assert.equal(isFreePointerTarget(null), false);
  assert.equal(isFreePointerTarget({ closest: () => ({}) }), false);
  assert.equal(isFreePointerTarget({ closest: () => null }), true);
  for (const [w, h] of [[360, 800], [1920, 1080], [3840, 2160]]) {
    const dpr = particleDpr(w, h, 3);
    assert.ok(dpr <= 1.5);
    assert.ok(w * h * dpr * dpr <= 2600000.001);
  }
});
