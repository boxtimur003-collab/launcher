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

function bubble(ctx, light, variant) {
  const shades = light ? ['#6c8fe0', '#b466ae', '#4b9ca1'] : ['#a8bfff', '#e9a1dc', '#76dcca'];
  const g = ctx.createRadialGradient(-4, -5, 1, 0, 0, 13);
  g.addColorStop(0, 'rgba(255,255,255,0.03)');
  g.addColorStop(.72, 'rgba(255,255,255,0.02)');
  g.addColorStop(1, light ? 'rgba(76,101,176,0.32)' : 'rgba(174,209,255,0.32)');
  ctx.beginPath(); ctx.arc(0, 0, 12.3, 0, TAU);
  ctx.fillStyle = g; ctx.fill();
  const rim = ctx.createLinearGradient(-10, -11, 10, 12);
  rim.addColorStop(0, '#fff'); rim.addColorStop(.24, shades[variant]);
  rim.addColorStop(.55, shades[(variant + 1) % 3]);
  rim.addColorStop(.8, shades[(variant + 2) % 3]); rim.addColorStop(1, '#fff');
  ctx.strokeStyle = rim; ctx.lineWidth = .75; ctx.stroke();
  ctx.beginPath(); ctx.arc(0, 0, 10.1, 3.65, 4.65);
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.25; ctx.globalAlpha = .92; ctx.stroke();
  ctx.beginPath(); ctx.arc(0, 0, 10.65, .35, 1.15);
  ctx.lineWidth = .6; ctx.globalAlpha = .55; ctx.stroke();
}

export function makeThemeSprites(kind, light = false) {
  if (kind === 'leaves') return LEAVES.map(p => sprite(ctx => leaf(ctx, p)));
  if (kind === 'petals') return PETALS.map(p => sprite(ctx => petal(ctx, p)));
  if (kind === 'snow') return SNOW.map((_, i) => sprite(ctx => snow(ctx, light, i)));
  if (kind === 'bubbles') return SNOW.map((_, i) => sprite(ctx => bubble(ctx, light, i)));
  return [];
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

export function moveParticle(p, dt) {
  p.phase += p.flutter * dt;
  p.angle += p.turn * dt;
  p.x += (p.vx + Math.sin(p.phase) * 14) * dt;
  p.y += p.vy * dt;
}

export function particleOutside(p, w, h) {
  const pad = p.size * 2;
  return p.x < -pad || p.x > w + pad || (p.vy > 0 ? p.y > h + pad : p.y < -pad);
}

export function paintParticle(ctx, p, sprites, kind) {
  const img = sprites[p.variant % sprites.length];
  if (!img) return;
  const size = p.size * 2;
  const flutter = kind === 'leaves' || kind === 'petals' ? .42 + Math.abs(Math.cos(p.phase)) * .58 : 1;
  ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.angle); ctx.scale(flutter, 1);
  ctx.globalAlpha = p.alpha; ctx.drawImage(img, -p.size, -p.size, size, size); ctx.restore();
}

export function hitBubble(particles, x, y) {
  // Return the smallest relative hit radius, favoring a near center over accidental edge hits.
  let index = -1, best = 1;
  for (let i = 0; i < particles.length; i++) {
    const p = particles[i];
    const radius = p.size * .83;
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

export function paintPop(ctx, pop, dt, light = false) {
  pop.elapsed += dt;
  const t = Math.min(1, pop.elapsed / .48);
  if (t >= 1) return false;
  const ease = 1 - (1 - t) ** 2;
  ctx.save(); ctx.translate(pop.x, pop.y);
  ctx.globalAlpha = (1 - t) * .85;
  ctx.strokeStyle = light ? '#6288bd' : '#c8e9ff';
  ctx.lineWidth = 1.6 * (1 - t) + .4;
  ctx.beginPath(); ctx.arc(0, 0, pop.size * (.72 + ease * .85), 0, TAU); ctx.stroke();
  ctx.fillStyle = light ? '#9a6dcb' : '#e5cfff';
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
