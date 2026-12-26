/** Shared decoration sprites and particle physics. Original vector artwork, baked once into tiny canvases. */
const TAU = Math.PI * 2;
const LEAVES = [
  ['#ffd270', '#dc822d', '#a94b22', '#743522'],
  ['#ffb56e', '#e26039', '#aa3831', '#6a2840'],
  ['#ffe2a0', '#dca23d', '#a86c25', '#6e4a22'],
  ['#f0c183', '#c57c43', '#845037', '#653825'],
];
const PETALS = [
  ['#fff0f8', '#f7a9cf', '#ce6d9d'],
  ['#fff5fb', '#f1badb', '#cc91c1'],
  ['#ffe2eb', '#fa8dbb', '#bd5d91'],
  ['#fef5ff', '#e6bdf6', '#b37ebe'],
];
const SNOW = ['#e7f7ff', '#acd9ff', '#ffffff'];

function sprite(draw) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 96;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.translate(48, 48);
    ctx.scale(3.2, 3.2);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    draw(ctx);
  }
  return canvas;
}

function leaf(ctx, palette) {
  // A lobed maple leaf, including its little curved stem and radiating veins.
  ctx.beginPath();
  ctx.moveTo(-1, 10);
  ctx.bezierCurveTo(-3, 10, -5, 6, -7, 5);
  ctx.lineTo(-12, 4); ctx.lineTo(-9, 1); ctx.lineTo(-13, -2);
  ctx.lineTo(-11, -3); ctx.lineTo(-12, -8); ctx.lineTo(-7, -6);
  ctx.lineTo(-6, -9); ctx.lineTo(-3, -5); ctx.lineTo(-3, -10);
  ctx.lineTo(0, -14); ctx.lineTo(2, -11); ctx.lineTo(4, -12);
  ctx.lineTo(4, -5); ctx.lineTo(8, -9); ctx.lineTo(8, -6);
  ctx.lineTo(13, -7); ctx.lineTo(11, -2); ctx.lineTo(13, 0);
  ctx.lineTo(9, 3); ctx.lineTo(10, 5); ctx.lineTo(4, 6);
  ctx.bezierCurveTo(3, 8, 1, 10, -1, 10); ctx.closePath();
  const g = ctx.createLinearGradient(-10, -13, 9, 9);
  palette.slice(0, 3).forEach((color, i) => g.addColorStop(i / 2, color));
  ctx.fillStyle = g; ctx.fill();
  ctx.strokeStyle = palette[3]; ctx.lineWidth = .32; ctx.stroke();
  ctx.save();
  ctx.clip();
  ctx.beginPath(); ctx.moveTo(-.5, 9); ctx.quadraticCurveTo(1, -3, 0, -13);
  ctx.moveTo(.4, 5); ctx.quadraticCurveTo(-5, 1, -11, -6);
  ctx.moveTo(.4, 4); ctx.quadraticCurveTo(6, 1, 12, -5);
  ctx.moveTo(-4, 1); ctx.lineTo(-10, 2);
  ctx.moveTo(-4, 1); ctx.lineTo(-5, -5);
  ctx.moveTo(5, 1); ctx.lineTo(9, 3);
  ctx.moveTo(5, 1); ctx.lineTo(7, -5);
  ctx.moveTo(.3, -4); ctx.lineTo(-3, -8);
  ctx.moveTo(.3, -4); ctx.lineTo(3, -8);
  ctx.strokeStyle = palette[3]; ctx.lineWidth = .58; ctx.globalAlpha = .68; ctx.stroke();
  ctx.restore();
  ctx.beginPath(); ctx.moveTo(-.5, 9); ctx.quadraticCurveTo(-.3, 12, -2.7, 14);
  ctx.strokeStyle = palette[3]; ctx.lineWidth = 1.05; ctx.stroke();
}

function petal(ctx, palette) {
  // A single cherry blossom petal: split tip, tapered base, curled edge and soft veins.
  ctx.beginPath();
  ctx.moveTo(-.3, 11.5);
  ctx.bezierCurveTo(-5, 9, -10.7, .8, -10.5, -5.8);
  ctx.bezierCurveTo(-10.2, -12.8, -4.5, -14, 0, -9.8);
  ctx.bezierCurveTo(4.5, -15.1, 11.1, -11.8, 11.0, -5.2);
  ctx.bezierCurveTo(10.9, 1.0, 5.6, 8.6, -.3, 11.5);
  ctx.closePath();
  const g = ctx.createRadialGradient(-4, -8, .2, -1, -4, 17);
  palette.forEach((c, i) => g.addColorStop(i / 2, c));
  ctx.fillStyle = g; ctx.fill();
  ctx.strokeStyle = palette[2]; ctx.lineWidth = .35; ctx.stroke();
  ctx.save(); ctx.clip();
  ctx.beginPath(); ctx.moveTo(-.3, 11.5); ctx.quadraticCurveTo(-2, 2, -3.4, -4.8);
  ctx.moveTo(-.3, 11.5); ctx.quadraticCurveTo(3, 2, 6.1, -5.0);
  ctx.strokeStyle = palette[2]; ctx.lineWidth = .42; ctx.globalAlpha = .55; ctx.stroke();
  ctx.beginPath(); ctx.moveTo(-8.8, -5.7); ctx.bezierCurveTo(-8.4, -10.3, -4.6, -12.6, -.7, -9.5);
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.35; ctx.globalAlpha = .65; ctx.stroke();
  ctx.restore();
}

function snow(ctx, light, variant) {
  // Six-fold crystalline geometry with branching arms (no circles masquerading as flakes).
  ctx.strokeStyle = light ? '#477fae' : SNOW[variant];
  ctx.lineWidth = variant === 1 ? .75 : 1.0;
  ctx.beginPath();
  for (let i = 0; i < 6; i++) {
    const a = i * Math.PI / 3;
    ctx.moveTo(Math.cos(a) * 1.3, Math.sin(a) * 1.3);
    ctx.lineTo(Math.cos(a) * 12.6, Math.sin(a) * 12.6);
    for (const [r, branch] of [[5.5, 2.8], [9.4, 3.4]]) {
      const px = Math.cos(a) * r, py = Math.sin(a) * r;
      for (const side of [-1, 1]) {
        ctx.moveTo(px, py);
        ctx.lineTo(px + Math.cos(a + side * Math.PI / 3) * branch, py + Math.sin(a + side * Math.PI / 3) * branch);
      }
    }
  }
  ctx.stroke();
  if (variant !== 1) {
    ctx.beginPath();
    for (let i = 0; i <= 6; i++) {
      const a = i * Math.PI / 3;
      if (i === 0) ctx.moveTo(3.8, 0);
      else ctx.lineTo(Math.cos(a) * 3.8, Math.sin(a) * 3.8);
    }
    ctx.lineWidth = .6; ctx.stroke();
  }
}

// Palette selection changes only existing sprite colors, never bubble count, speed or hit radius.
const iridescentDark = { shades: ['#a8bfff', '#e9a1dc', '#76dcca'], edge: 'rgba(174,209,255,0.32)', highlight: '#fff', popRing: '#c8e9ff', popFill: '#e5cfff' };
const iridescentLight = { shades: ['#6c8fe0', '#b466ae', '#4b9ca1'], edge: 'rgba(76,101,176,0.32)', highlight: '#fff', popRing: '#6288bd', popFill: '#9a6dcb' };
const matrixDark = { shades: ['#70e59a', '#2fbd69', '#a8eb8b'], edge: 'rgba(32,138,69,0.28)', highlight: '#e3ffe5', popRing: '#8df2ac', popFill: '#42d782' };
const matrixLight = { shades: ['#338e58', '#11633d', '#72a84d'], edge: 'rgba(31,113,62,0.26)', highlight: '#d8ffdf', popRing: '#398c56', popFill: '#278c5d' };
const autumnDark = { shades: ['#bd9560', '#965a37', '#d0803f'], edge: 'rgba(86,39,13,0.40)', highlight: '#f3d9b4', popRing: '#d2ab76', popFill: '#a9673a' };
const autumnLight = { shades: ['#a36b34', '#9c4c30', '#da9a46'], edge: 'rgba(115,63,29,0.27)', highlight: '#fff0d6', popRing: '#ac753d', popFill: '#b06442' };
const cyberDark = { shades: ['#ef6bb3', '#29dce9', '#a182f2'], edge: 'rgba(62,107,153,0.30)', highlight: '#e9eeff', popRing: '#8ce6ec', popFill: '#ea9bcb' };
const cyberLight = { shades: ['#c63288', '#198f9f', '#805bbd'], edge: 'rgba(85,57,139,0.24)', highlight: '#fff1fd', popRing: '#4ca8b9', popFill: '#bd5898' };
const winterDark = { shades: ['#a4d8ff', '#7aa8ee', '#cee9f8'], edge: 'rgba(121,179,235,0.29)', highlight: '#f4fbff', popRing: '#a8d7ff', popFill: '#8fb7eb' };
const winterLight = { shades: ['#4f91cc', '#476cb2', '#7cb0d0'], edge: 'rgba(61,113,181,0.23)', highlight: '#effaff', popRing: '#4f8dc6', popFill: '#6785c6' };
const animeDark = { shades: ['#efa9d2', '#b98ce8', '#e6bddf'], edge: 'rgba(183,109,194,0.29)', highlight: '#fff2fc', popRing: '#f0b5de', popFill: '#c6a0ec' };
const animeLight = { shades: ['#b563a2', '#8860bd', '#cf8caa'], edge: 'rgba(131,66,156,0.25)', highlight: '#fff3fa', popRing: '#a971bc', popFill: '#c477ab' };
const neutralDark = { shades: ['#bfc4d0', '#8e9db5', '#d3b88f'], edge: 'rgba(132,137,156,0.25)', highlight: '#f0f3f5', popRing: '#b2c5db', popFill: '#c8b69b' };
const neutralLight = { shades: ['#73849a', '#59677b', '#a38457'], edge: 'rgba(91,103,127,0.24)', highlight: '#f3f4f6', popRing: '#778b9c', popFill: '#a18c6b' };
const gradientDark = { shades: ['#e7a484', '#c88bb7', '#b3a5db'], edge: 'rgba(175,99,124,0.25)', highlight: '#ffe9d9', popRing: '#f0ba98', popFill: '#cc98c7' };
const gradientLight = { shades: ['#b77754', '#9e659c', '#8d79b5'], edge: 'rgba(142,80,113,0.24)', highlight: '#fff5e9', popRing: '#ae7c71', popFill: '#a678ad' };
const palettePairs = {
  glass: [iridescentDark, iridescentLight], bubbles: [iridescentDark, iridescentLight], light: [iridescentDark, iridescentLight],
  matrix: [matrixDark, matrixLight], forest: [matrixDark, matrixLight],
  autumn: [autumnDark, autumnLight], sunset: [autumnDark, autumnLight],
  cyber: [cyberDark, cyberLight], neon: [cyberDark, cyberLight],
  winter: [winterDark, winterLight], snow: [winterDark, winterLight], midnight: [winterDark, winterLight],
  anime: [animeDark, animeLight], aurora: [animeDark, animeLight],
  minimal: [neutralDark, neutralLight], graphite: [neutralDark, neutralLight],
  gradient: [gradientDark, gradientLight],
};
// Static table lookup; style/appearance changes rebuild the three tiny sprites only once.
export function resolveBubblePalette(theme = 'glass', light = false, accent = '') {
  if (theme === 'classic') {
    theme = accent === 'amber' ? 'autumn' : accent === 'blue' ? 'winter' : 'matrix';
  }
  return (Object.prototype.hasOwnProperty.call(palettePairs, theme) ? palettePairs[theme] : palettePairs.glass)[light ? 1 : 0];
}

function bubble(ctx, palette, variant) {
  const { shades, edge, highlight } = palette;
  const g = ctx.createRadialGradient(-4, -5, 1, 0, 0, 13);
  g.addColorStop(0, 'rgba(255,255,255,0.03)');
  g.addColorStop(.72, 'rgba(255,255,255,0.02)');
  g.addColorStop(1, edge);
  ctx.beginPath(); ctx.arc(0, 0, 12.3, 0, TAU);
  ctx.fillStyle = g; ctx.fill();
  const rim = ctx.createLinearGradient(-10, -11, 10, 12);
  rim.addColorStop(0, highlight); rim.addColorStop(.24, shades[variant]);
  rim.addColorStop(.55, shades[(variant + 1) % 3]);
  rim.addColorStop(.8, shades[(variant + 2) % 3]); rim.addColorStop(1, highlight);
  ctx.strokeStyle = rim; ctx.lineWidth = .75; ctx.stroke();
  ctx.beginPath(); ctx.arc(0, 0, 10.1, 3.65, 4.65);
  ctx.strokeStyle = highlight; ctx.lineWidth = 1.25; ctx.globalAlpha = .92; ctx.stroke();
  ctx.beginPath(); ctx.arc(0, 0, 10.65, .35, 1.15);
  ctx.lineWidth = .6; ctx.globalAlpha = .55; ctx.stroke();
}

export function makeThemeSprites(kind, light = false, bubblePalette = resolveBubblePalette('glass', light)) {
  if (kind === 'leaves') return LEAVES.map(p => sprite(ctx => leaf(ctx, p)));
  if (kind === 'petals') return PETALS.map(p => sprite(ctx => petal(ctx, p)));
  if (kind === 'snow') return SNOW.map((_, i) => sprite(ctx => snow(ctx, light, i)));
  if (kind === 'bubbles') return SNOW.map((_, i) => sprite(ctx => bubble(ctx, bubblePalette, i)));
  return [];
}

/** Adjustable motion rate, independent of fixed frame budget and pop lifetime. */
export function normalizeFxSpeed(value) {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.round(Math.max(.5, Math.min(1.5, value)) * 10) / 10 : 1;
}
export function themeFxSpeed(speeds, theme) {
  if (!speeds || typeof speeds !== 'object' || !Object.prototype.hasOwnProperty.call(speeds, theme)) return 1;
  return normalizeFxSpeed(speeds[theme]);
}

export function particleCount(kind, w, h) {
  const area = Math.max(0, w * h);
  const [cap, density, min] = kind === 'snow' ? [78, 15500, 13] :
    kind === 'bubbles' ? [35, 34000, 9] : [42, 25000, 9];
  return Math.min(cap, Math.max(min, Math.round(area / density)));
}

export function particleDpr(w, h, dpr = 1) {
  // Keep the fill rate under ~2.6M backing pixels at 4K/Retina.
  return Math.min(1.5, dpr, Math.sqrt(2600000 / Math.max(1, w * h)));
}

export function spawnParticle(kind, w, h, anywhere = false, rnd = Math.random) {
  const depth = .35 + rnd() * .65, snow = kind === 'snow', bubbles = kind === 'bubbles';
  const size = bubbles ? 16 + depth * 26 : snow ? 4 + depth * 9 : 8 + depth * 12;
  return {
    x: rnd() * w, y: anywhere ? rnd() * h : bubbles ? h + size * 2 : -size * 2,
    vx: (rnd() - .45) * (bubbles ? 12 : snow ? 17 : 28),
    vy: (bubbles ? -1 : 1) * (snow ? 12 + depth * 22 : bubbles ? 14 + depth * 22 : 19 + depth * 32),
    size, angle: rnd() * TAU, turn: (rnd() - .5) * (bubbles ? .2 : snow ? .45 : 1.35),
    phase: rnd() * TAU, flutter: .8 + rnd() * 1.2, alpha: .5 + depth * .4,
    variant: Math.floor(rnd() * (snow || bubbles ? 3 : 4)),
  };
}

/** Scale chat-local sprites without leaving their initial off-screen spawn
 * position based on the unscaled radius. */
export function scaleParticle(p, factor, height, anywhere) {
  p.size *= factor;
  if (!anywhere) p.y = p.vy < 0 ? height + p.size * 2 : -p.size * 2;
}

export function moveParticle(p, dt) {
  p.phase += p.flutter * dt;
  p.angle += p.turn * dt;
  p.x += (p.vx + Math.sin(p.phase) * 14) * dt;
  p.y += p.vy * dt;
}

const BUBBLE_CAP = 35, COLLISION_CAP = 58, ESCAPE_CAP = 240, FAST_ESCAPE_CAP = 420;
const ESCAPE_REARM = .20, FAST_ESCAPE_REARM = .075;
/** A suspended effect should not resume with a stale cursor impulse or pop. */
export function resetBubbleMotion(particles) {
  for (let i = 0; i < Math.min(BUBBLE_CAP, particles.length); i++) {
    const p = particles[i];
    p.reactionX = p.reactionY = p.evadeCooldown = p.squash = 0;
    p.evadeUntil = undefined;
  }
}
function addBubbleImpulse(p, dx, dy, cap = COLLISION_CAP) {
  let x = (p.reactionX || 0) + dx, y = (p.reactionY || 0) + dy;
  const length2 = x * x + y * y;
  // Collisions remain gentle and cannot cancel a faster pointer escape.
  const limit = Math.min(FAST_ESCAPE_CAP, Math.max(cap, Math.hypot(p.reactionX || 0, p.reactionY || 0)));
  if (length2 > limit * limit) {
    const k = limit / Math.sqrt(length2); x *= k; y *= k;
  }
  p.reactionX = x; p.reactionY = y;
}

/** React to a bounded segment of real pointer motion before the next paint.
 * A fast cursor can cross the whole reach between two 30fps frames. Never
 * move a sprite or consume an event here; its existing capped impulse is
 * integrated by the normal animation frame. A first direct center hit stays catchable. */
export function reactBubblesToPointer(particles, x, y, previousX = x, previousY = y, fast = false, now = NaN) {
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(previousX) || !Number.isFinite(previousY)) return;
  const sx = x - previousX, sy = y - previousY, segment2 = sx * sx + sy * sy;
  if (!Number.isFinite(segment2)) return;
  const timed = Number.isFinite(now);
  const x0 = Math.min(x, previousX), x1 = Math.max(x, previousX);
  const y0 = Math.min(y, previousY), y1 = Math.max(y, previousY);
  for (let i = 0; i < Math.min(BUBBLE_CAP, particles.length); i++) {
    const p = particles[i];
    // Wall-clock rearm is independent of clamped paint dt. Pointer events can
    // arrive many times between frames, but each bubble can escape only once
    // per bounded period. Legacy deterministic callers use realDt as before.
    if (timed && Number.isFinite(p.evadeUntil)) {
      p.evadeCooldown = Math.max(0, (p.evadeUntil - now) / 1000);
    }
    if ((p.evadeCooldown || 0) > 0) continue;
    const reach = p.size + Math.min(100, 64 + p.size * .8);
    // Cheap bounding-box rejection before projection/sqrt on high-poll mice.
    if (p.x < x0 - reach || p.x > x1 + reach || p.y < y0 - reach || p.y > y1 + reach) continue;
    const projection = segment2 > 0 ? Math.max(0, Math.min(1, ((p.x - previousX) * sx + (p.y - previousY) * sy) / segment2)) : 0;
    const nearestX = previousX + sx * projection, nearestY = previousY + sy * projection;
    let dx = p.x - nearestX, dy = p.y - nearestY;
    const distance = Math.hypot(dx, dy);
    if (distance >= reach) continue;
    if (distance <= p.size * .42) {
      // A fast approach crossing the center must still count; a stationary
      // center hit (or the first observed direct click) must remain catchable.
      dx = p.x - previousX; dy = p.y - previousY;
      if (segment2 === 0 || Math.hypot(dx, dy) <= p.size * .42) continue;
    }
    const length = Math.hypot(dx, dy);
    const cap = fast ? FAST_ESCAPE_CAP : ESCAPE_CAP;
    const start = fast ? 330 : 205;
    const strength = start + (cap - start) * (1 - distance / reach);
    // Reset the evasion vector away from the latest approach instead of
    // adding an opposing impulse that cancels velocity when a cursor chases
    // from the other side. Collision impulses retain their existing caps.
    p.reactionX = dx / length * strength;
    p.reactionY = dy / length * strength;
    p.evadeCooldown = fast ? FAST_ESCAPE_REARM : ESCAPE_REARM;
    p.evadeUntil = timed ? now + p.evadeCooldown * 1000 : undefined;
  }
}

/** Bounded bubble-only physics. Pointer approach creates a brief bounded acceleration, then a catchable pause. */
export function moveBubbles(particles, motionDt, realDt = motionDt, pointerX = NaN, pointerY = NaN, fast = false, now = NaN) {
  const count = Math.min(BUBBLE_CAP, particles.length);
  const dt = Math.max(0, Math.min(.135, Number.isFinite(motionDt) ? motionDt : 0));
  const rt = Math.max(0, Math.min(.09, Number.isFinite(realDt) ? realDt : 0));
  const damping = Math.exp(-2.6 * rt);
  const timed = Number.isFinite(now);
  for (let i = 0; i < count; i++) {
    const p = particles[i];
    moveParticle(p, dt);
    p.evadeCooldown = timed && Number.isFinite(p.evadeUntil)
      ? Math.max(0, (p.evadeUntil - now) / 1000)
      : Math.max(0, (p.evadeCooldown || 0) - rt);
    p.squash = Math.max(0, (p.squash || 0) - rt * .85);
    p.reactionX = (p.reactionX || 0) * damping;
    p.reactionY = (p.reactionY || 0) * damping;
  }
  reactBubblesToPointer(particles, pointerX, pointerY, pointerX, pointerY, fast, now);
  for (let i = 0; i < count; i++) {
    const p = particles[i];
    p.x += p.reactionX * rt;
    p.y += p.reactionY * rt;
  }
  // With the fixed 35-sprite budget, two passes cost at most 1190 pair checks per painted frame.
  // Gentle positional separation prevents stacked bubbles; velocity impulses are capped independently.
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < count; i++) {
      const a = particles[i];
      for (let j = i + 1; j < count; j++) {
        const b = particles[j], dx = a.x - b.x, dy = a.y - b.y;
        const minimum = (a.size + b.size) * .79, d2 = dx * dx + dy * dy;
        if (d2 >= minimum * minimum) continue;
        const d = Math.sqrt(d2);
        // Coincident centers get a stable direction, never division by zero.
        const nx = d > .001 ? dx / d : ((i + j) & 1 ? 1 : 0);
        const ny = d > .001 ? dy / d : ((i + j) & 1 ? 0 : 1);
        const overlap = minimum - d, push = Math.min(7, overlap * .52);
        a.x += nx * push; a.y += ny * push; b.x -= nx * push; b.y -= ny * push;
        if (pass === 0 && overlap > .35) {
          const impulse = Math.min(13, 4 + overlap * .4);
          addBubbleImpulse(a, nx * impulse, ny * impulse);
          addBubbleImpulse(b, -nx * impulse, -ny * impulse);
          a.squash = Math.max(a.squash, .11); b.squash = Math.max(b.squash, .11);
        }
      }
    }
  }
}

export function particleOutside(p, w, h) {
  const pad = p.size * 2;
  // An escape can push an upward-floating bubble out through the bottom.
  // Spawn starts exactly at the boundary, so it remains valid until moving outside.
  return p.x < -pad || p.x > w + pad || p.y > h + pad || p.y < -pad;
}

export function paintParticle(ctx, p, sprites, kind) {
  const img = sprites[p.variant % sprites.length];
  if (!img) return;
  const size = p.size * 2;
  const flutter = kind === 'leaves' || kind === 'petals' ? .42 + Math.abs(Math.cos(p.phase)) * .58 : 1;
  const squash = kind === 'bubbles' ? Math.min(.11, Math.max(0, p.squash || 0)) : 0;
  ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.angle); ctx.scale(flutter * (1 - squash), 1 + squash * .7);
  ctx.globalAlpha = p.alpha; ctx.drawImage(img, -p.size, -p.size, size, size); ctx.restore();
}

export function hitBubble(particles, x, y) {
  // Return the smallest relative hit radius, favoring a near center over accidental edge hits.
  let index = -1, best = 1;
  for (let i = 0; i < particles.length; i++) {
    const p = particles[i];
    const radius = p.size * .94;
    const d = ((p.x - x) ** 2 + (p.y - y) ** 2) / (radius * radius);
    if (d <= best) { index = i; best = d; }
  }
  return index;
}

export function bubblePop(p, rnd = Math.random) {
  return {
    x: p.x, y: p.y, size: p.size, elapsed: 0,
    drops: Array.from({ length: 10 }, (_, i) => ({
      angle: i * TAU / 10 + (rnd() - .5) * .3,
      speed: .85 + rnd() * .5, radius: .9 + rnd() * 1.1,
    })),
  };
}

export function paintPop(ctx, pop, dt, light = false, bubblePalette = resolveBubblePalette('glass', light)) {
  pop.elapsed += dt;
  const t = Math.min(1, pop.elapsed / .48);
  if (t >= 1) return false;
  const ease = 1 - (1 - t) ** 2;
  ctx.save(); ctx.translate(pop.x, pop.y);
  ctx.globalAlpha = (1 - t) * .85;
  ctx.strokeStyle = bubblePalette.popRing;
  ctx.lineWidth = 1.6 * (1 - t) + .4;
  ctx.beginPath(); ctx.arc(0, 0, pop.size * (.72 + ease * .85), 0, TAU); ctx.stroke();
  ctx.fillStyle = bubblePalette.popFill;
  for (const drop of pop.drops) {
    const r = pop.size * (1 + ease * drop.speed);
    ctx.beginPath();
    ctx.arc(Math.cos(drop.angle) * r, Math.sin(drop.angle) * r + 18 * t * t, drop.radius * (1 - t * .6), 0, TAU);
    ctx.fill();
  }
  ctx.restore();
  return true;
}

/** Does not take over clicks on controls, active chat items, links or editable content. */
export function isFreePointerTarget(target) {
  return !!target && typeof target.closest === 'function' &&
    !target.closest('button,a,input,textarea,select,label,[role="button"],[contenteditable],.bubble,.msg,.item,.composer,.modal,.modal-bg,.incoming,.toast,video,audio');
}

/** Capture actual pointer gestures passively, never consuming app input. Track bubble identity at down so it cannot drift away before release. */
export function bindBubblePointer(win, doc, { active, point, clear, hit, pop }) {
  let gesture = null, previous = null;
  const capture = { capture: true, passive: true };
  const allowed = target => !!target && typeof target.closest === 'function' &&
    !target.closest('input,textarea,select,[contenteditable],video,audio,.modal,.modal-bg,.tc-settings,.incoming,.toast');
  const clearHover = () => { previous = null; clear(); };
  const reset = () => { gesture = null; clearHover(); };
  const move = event => {
    if (!active()) { reset(); return; }
    if (gesture && gesture.id === event.pointerId && Math.hypot(event.clientX - gesture.x, event.clientY - gesture.y) > 10) gesture = null;
    // Hover never takes over UI input. Modal/form targets should only gate
    // click-to-pop, not evasion of visibly painted decoration above them.
    if (event.pointerType === 'touch' || event.buttons || event.isPrimary === false) { clearHover(); return; }
    const x = event.clientX, y = event.clientY, at = performance.now();
    if (!Number.isFinite(x) || !Number.isFinite(y)) { clearHover(); return; }
    const prior = previous && previous.id === event.pointerId && at - previous.at <= 120 ? previous : null;
    previous = { x, y, at, id: event.pointerId };
    point(x, y, prior?.x ?? x, prior?.y ?? y);
  };
  const down = event => {
    reset();
    if (!active() || event.button !== 0 || event.isPrimary === false || !allowed(event.target)) return;
    const particle = hit(event.clientX, event.clientY);
    if (particle) gesture = { id: event.pointerId, x: event.clientX, y: event.clientY, at: performance.now(), particle };
  };
  const up = event => {
    const saved = gesture; reset();
    if (!saved || saved.id !== event.pointerId || event.button !== 0 || !active() || !allowed(event.target)) return;
    if (performance.now() - saved.at > 700 || Math.hypot(event.clientX - saved.x, event.clientY - saved.y) > 10) return;
    pop(saved.particle);
  };
  win.addEventListener('pointermove', move, capture);
  win.addEventListener('pointerdown', down, capture);
  win.addEventListener('pointerup', up, capture);
  win.addEventListener('pointercancel', reset, capture);
  win.addEventListener('blur', reset);
  win.addEventListener('resize', reset);
  doc.addEventListener('pointerleave', reset);
  doc.addEventListener('visibilitychange', reset);
  return () => {
    reset();
    win.removeEventListener('pointermove', move, capture);
    win.removeEventListener('pointerdown', down, capture);
    win.removeEventListener('pointerup', up, capture);
    win.removeEventListener('pointercancel', reset, capture);
    win.removeEventListener('blur', reset);
    win.removeEventListener('resize', reset);
    doc.removeEventListener('pointerleave', reset);
    doc.removeEventListener('visibilitychange', reset);
  };
}
