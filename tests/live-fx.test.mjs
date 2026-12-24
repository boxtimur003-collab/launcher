import test from 'node:test';
import assert from 'node:assert/strict';
import {
  bubblePop, hitBubble, isFreePointerTarget, moveParticle, moveBubbles, reactBubblesToPointer, bindBubblePointer, paintParticle, particleCount,
  particleDpr, particleOutside, spawnParticle, makeThemeSprites, paintPop, resolveBubblePalette, normalizeFxSpeed, themeFxSpeed,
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


test('bubble colors follow theme without altering geometry, count or Glass iridescence', () => {
  const glass = resolveBubblePalette('glass', false);
  assert.deepEqual(glass.shades, ['#a8bfff', '#e9a1dc', '#76dcca']);
  assert.deepEqual(resolveBubblePalette('glass', true).shades, ['#6c8fe0', '#b466ae', '#4b9ca1']);
  assert.equal(resolveBubblePalette('unknown'), glass);
  assert.equal(resolveBubblePalette('bubbles'), glass);
  const matrix = resolveBubblePalette('matrix'), autumn = resolveBubblePalette('autumn');
  assert.equal(resolveBubblePalette('matrix'), matrix, 'cached constant palette');
  assert.notDeepEqual(matrix.shades, glass.shades);
  assert.notDeepEqual(autumn.shades, glass.shades);
  const rgb = color => [1,3,5].map(i => parseInt(color.slice(i,i+2),16));
  for (const color of matrix.shades) { const [r,g,b] = rgb(color); assert.ok(g > r && g > b, 'green'); }
  for (const color of autumn.shades) { const [r,g,b] = rgb(color); assert.ok(r > g && g > b, 'warm copper'); }
  assert.equal(resolveBubblePalette('classic', false, 'amber'), autumn);
  assert.equal(resolveBubblePalette('classic', false, 'green'), matrix);
  assert.equal(particleCount('bubbles', 3840, 2160), 35);
  const logs = [];
  const previous = globalThis.document;
  try {
    globalThis.document = { createElement: () => ({ getContext: () => ({
      translate(){},scale(){},beginPath(){},arc(){},fill(){},stroke(){},save(){},restore(){},
      createRadialGradient: () => ({addColorStop: (_,c) => logs.push(c)}),
      createLinearGradient: () => ({addColorStop: (_,c) => logs.push(c)}),
    }) }) };
    assert.equal(makeThemeSprites('bubbles', false, matrix).length, 3);
    assert.ok(logs.includes(matrix.edge) && logs.includes(matrix.shades[0]));
    assert.equal(makeThemeSprites('bubbles', false, autumn).length, 3);
    assert.ok(logs.includes(autumn.edge) && logs.includes(autumn.shades[0]));
  } finally { if (previous === undefined) delete globalThis.document; else globalThis.document = previous; }
  const ctx = {save(){},translate(){},beginPath(){},arc(){},stroke(){},fill(){},restore(){}};
  const particle = spawnParticle('bubbles', 360, 800, true, rnd);
  assert.equal(paintPop(ctx, bubblePop(particle, rnd), .1, false, autumn), true);
  assert.equal(ctx.strokeStyle, autumn.popRing);
  assert.equal(ctx.fillStyle, autumn.popFill);
  assert.equal(paintPop(ctx, bubblePop(particle, rnd), .5, false, matrix), false, 'same .48s pop lifetime');
});


test('theme speeds are independent, finite, bounded and do not alter frame budget', () => {
  for (const invalid of [undefined, null, NaN, Infinity, '0.5', {}]) assert.equal(normalizeFxSpeed(invalid), 1);
  assert.equal(normalizeFxSpeed(-100), .5);
  assert.equal(normalizeFxSpeed(100), 1.5);
  assert.equal(normalizeFxSpeed(1.24), 1.2);
  assert.equal(themeFxSpeed({matrix: .6, autumn: 1.4}, 'matrix'), .6);
  assert.equal(themeFxSpeed({matrix: .6, autumn: 1.4}, 'autumn'), 1.4);
  assert.equal(themeFxSpeed({matrix: .6}, 'glass'), 1);
  assert.equal(themeFxSpeed(Object.create({matrix: .5}), 'matrix'), 1);
  const a = spawnParticle('leaves', 360, 800, true, rnd), b = { ...a }, start = a.y;
  moveParticle(a, .1 * normalizeFxSpeed(.5));
  moveParticle(b, .1 * normalizeFxSpeed(1.5));
  assert.ok(Math.abs((b.y - start)/(a.y - start)-3) < 1e-8);
  assert.equal(particleCount('bubbles', 3840, 2160), 35);
});


test('bubble evasion is capped, throttled and leaves center hits and touch catchable', () => {
  const b = { ...spawnParticle('bubbles', 360, 800, true, rnd), x: 100, y: 100, vx: 0, vy: 0 };
  const direct = {...b};
  moveBubbles([direct], 0, .033, 100, 100);
  assert.equal(direct.evadeCooldown, 0);
  assert.equal(hitBubble([direct], 100, 100), 0);
  moveBubbles([b], 0, .033, 60, 100);
  assert.ok(b.reactionX > 0);
  assert.ok(b.evadeCooldown > 0);
  assert.ok(Math.hypot(b.reactionX,b.reactionY) <= 190.0001);
  const before = b.reactionX;
  moveBubbles([b], 0, .033, 140, 100);
  assert.ok(b.reactionX > 0 && b.reactionX < before);
  const touch = {...direct};
  moveBubbles([touch], 0, .033);
  assert.equal(touch.evadeCooldown, 0);
  assert.equal(hitBubble([touch], 100, 100), 0);
});

test('pointer approach starts before the edge and visibly escapes, then decays into catchable pause', () => {
  const b={...spawnParticle('bubbles',360,800,true,rnd),x:180,y:200,vx:0,vy:0,phase:0,flutter:0};
  const x=b.x, pointer=x-b.size-70;
  moveBubbles([b],0,.033,pointer,b.y);
  assert.ok(b.reactionX>=140);assert.ok(b.evadeCooldown>=.57);
  for(let i=0;i<8;i++)moveBubbles([b],0,.033,pointer,b.y);
  assert.ok(b.x-x>=15);assert.ok(b.reactionX<100 && b.evadeCooldown>0);
  for(let i=0;i<15;i++)moveBubbles([b],0,.033,NaN,NaN);
  assert.ok(b.reactionX<25);assert.equal(hitBubble([b],b.x,b.y),0);
});
test('bubble collisions separate gently with bounded work and temporary squash', () => {
  const a = {...spawnParticle('bubbles',360,800,true,rnd),x:100,y:100,size:20,vx:0,vy:0};
  const b = {...a};
  moveBubbles([a,b], 0,.033);
  assert.ok(Math.hypot(a.x-b.x,a.y-b.y)>0);
  assert.ok(a.squash>0 && a.squash<=.11);
  assert.ok(Math.hypot(a.reactionX,a.reactionY)<=58.0001);
  const transforms=[];
  paintParticle({save(){},restore(){},translate(){},rotate(){},drawImage(){},scale(x,y){transforms.push(x,y);}},a,[{}],'bubbles');
  assert.ok(transforms[0]<1 && transforms[1]>1);
  for(let i=0;i<20;i++) moveBubbles([a,b],0,.033);
  assert.ok(Math.hypot(a.x-b.x,a.y-b.y)>=(a.size+b.size)*.79-.001);
  assert.equal(a.squash,0);
  const many=Array.from({length:36},(_,index)=>({...a,x:index*100,y:100, reactionX:0,reactionY:0}));
  const excess={...many[35]};
  moveBubbles(many,.033,.033);
  assert.deepEqual(many[35],excess,'hard cap on physics');
});

test('a fast native pointer trajectory crossing between painted frames applies an immediate bounded reaction', () => {
  const b={...spawnParticle('bubbles',360,800,true,rnd),x:180,y:200,vx:0,vy:0,phase:0,flutter:0};
  const first={...b};
  reactBubblesToPointer([first],180,200);
  assert.equal(first.reactionX,undefined,'first center sample remains catchable');
  reactBubblesToPointer([b],340,200,20,200);
  assert.ok(b.reactionX>=145 && b.reactionX<=190);
  assert.equal(b.x,180,'input handler does not move the particle');
  const reaction=b.reactionX;
  reactBubblesToPointer([b],20,200,340,200);
  assert.equal(b.reactionX,reaction,'cooldown bounds rapid input');
  for(let i=0;i<8;i++) moveBubbles([b],0,.033);
  assert.ok(b.x-180>=27,'visible escape despite missing intermediate paint samples');
});

test('hover on a modal and input still reacts, but actual click-to-pop remains gated and events passive', () => {
  const listeners=new Map(), points=[], pops=[], clears=[];
  const target={closest:()=>({})};
  const win={addEventListener:(type,fn,opts)=>{if(type.startsWith('pointer'))assert.equal(opts.passive,true);listeners.set(type,fn);},removeEventListener:type=>listeners.delete(type)};
  const doc={addEventListener(){},removeEventListener(){}};
  const dispose=bindBubblePointer(win,doc,{active:()=>true,point:(...args)=>points.push(args),clear:()=>clears.push(true),hit:()=>({}),pop:p=>pops.push(p)});
  const ev={target,pointerId:1,pointerType:'mouse',button:0,buttons:0,isPrimary:true,clientX:20,clientY:100};
  listeners.get('pointermove')(ev);
  listeners.get('pointermove')({...ev,clientX:300});
  assert.deepEqual(points,[[20,100,20,100],[300,100,20,100]]);
  listeners.get('pointerdown')(ev);listeners.get('pointerup')(ev);
  assert.equal(pops.length,0);
  listeners.get('pointermove')({...ev,pointerType:'touch'});
  listeners.get('pointermove')({...ev,clientX:70});
  assert.deepEqual(points.at(-1),[70,100,70,100]);
  dispose();assert.ok(clears.length>0);
});

test('optional fast bubble response is stronger and re-arms sooner without advancing extra frames', () => {
  const seed={...spawnParticle('bubbles',360,800,true,rnd),x:180,y:200,vx:0,vy:0,phase:0,flutter:0};
  const normal={...seed}, fast={...seed};
  reactBubblesToPointer([normal],90,200,90,200);
  reactBubblesToPointer([fast],90,200,90,200,true);
  assert.ok(fast.reactionX>normal.reactionX*1.5 && fast.reactionX<=320);
  assert.ok(fast.evadeCooldown<normal.evadeCooldown);
  for(let i=0;i<8;i++){moveBubbles([normal],0,.033);moveBubbles([fast],0,.033,NaN,NaN,true);}
  assert.ok(fast.x-180>(normal.x-180)*1.5);
  assert.ok(fast.evadeCooldown<.03&&normal.evadeCooldown>.25);
});

test('chat-specific canvas has a single adaptive backing-store and combined particle budget', async()=>{
  const {chatFxBudget}=await import('../web/assets/chat-fx.mjs');
  for(const [w,h] of [[360,800],[1920,1080],[3840,2160]]){
    const norm=chatFxBudget(w,h,3,8,8),low=chatFxBudget(w,h,3,4,4),both=chatFxBudget(w,h,3,8,8,true);
    assert.ok(w*h*norm.dpr**2<=900000.01);
    assert.ok(w*h*low.dpr**2<=500000.01);
    assert.ok(norm.interval>=33&&low.interval>norm.interval);
    assert.ok(both.density<norm.density&&low.density<norm.density);
  }
});

test('decoration scheduler wakes ahead of compositor but rejects early paints', async()=>{
  const {readFileSync}=await import('node:fs');
  const web=readFileSync(new URL('../web/assets/chat-fx.mjs',import.meta.url),'utf8');
  const native=readFileSync(new URL('../src/renderer/components/StyleFx.tsx',import.meta.url),'utf8');
  assert.match(web,/budget.interval-8-\(performance.now\(\)-last\)/);
  assert.match(web,/now-last<budget.interval-2.5/);
  assert.match(native,/interval - 8 - \(performance.now\(\) - last\)/);
  assert.match(native,/t-last<interval-2.5/);
});
