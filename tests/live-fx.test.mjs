import test from 'node:test';
import assert from 'node:assert/strict';
import {
  bubblePop, hitBubble, isFreePointerTarget, moveParticle, moveBubbles, reactBubblesToPointer, bindBubblePointer, paintParticle, particleCount,
  particleDpr, particleOutside, spawnParticle, scaleParticle, resetBubbleMotion, makeThemeSprites, paintPop, resolveBubblePalette, normalizeFxSpeed, themeFxSpeed,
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
  assert.ok(Math.hypot(b.reactionX,b.reactionY) <= 240.0001);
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
  assert.ok(b.reactionX>=205);assert.ok(b.evadeCooldown>=.19);
  for(let i=0;i<8;i++)moveBubbles([b],0,.033,NaN,NaN);
  assert.ok(b.x-x>=35);assert.ok(b.reactionX<125 && b.evadeCooldown===0);
  for(let i=0;i<20;i++)moveBubbles([b],0,.033,NaN,NaN);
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
  assert.ok(b.reactionX>=205 && b.reactionX<=240);
  assert.equal(b.x,180,'input handler does not move the particle');
  const reaction=b.reactionX;
  reactBubblesToPointer([b],20,200,340,200);
  assert.equal(b.reactionX,reaction,'cooldown bounds rapid input');
  for(let i=0;i<8;i++) moveBubbles([b],0,.033);
  assert.ok(b.x-180>=40,'visible escape despite missing intermediate paint samples');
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
  assert.ok(fast.reactionX>normal.reactionX*1.5 && fast.reactionX<=420);
  assert.ok(fast.evadeCooldown<normal.evadeCooldown);
  for(let i=0;i<3;i++){moveBubbles([normal],0,.033);moveBubbles([fast],0,.033,NaN,NaN,true);}
  assert.ok(fast.x-180>(normal.x-180)*1.5);
  assert.ok(fast.evadeCooldown===0&&normal.evadeCooldown>.09);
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

test('actual pointer rearm is measured from monotonic input time even without a single paint', () => {
  const seed={...spawnParticle('bubbles',360,800,true,rnd),x:180,y:200,vx:0,vy:0,phase:0,flutter:0};
  const normal={...seed}, fast={...seed};
  reactBubblesToPointer([normal],90,200,90,200,false,1000);
  reactBubblesToPointer([fast],90,200,90,200,true,1000);
  assert.ok(normal.reactionX>=205 && normal.reactionX<=240);
  assert.ok(fast.reactionX>=330 && fast.reactionX<=420);
  assert.equal(normal.evadeUntil,1200);assert.equal(fast.evadeUntil,1075);
  // No paint/frame progression. Fast should react from the other side at 80ms.
  reactBubblesToPointer([normal],270,200,270,200,false,1080);
  reactBubblesToPointer([fast],270,200,270,200,true,1080);
  assert.ok(normal.reactionX>0);
  assert.ok(fast.reactionX<=-330,'fast reaction turns away immediately once re-armed');
  assert.equal(fast.evadeUntil,1155);
  reactBubblesToPointer([normal],270,200,270,200,false,1201);
  assert.ok(normal.reactionX<=-205,'normal re-arms in 200ms irrespective of paint rate');
  assert.equal(normal.x,180);assert.equal(fast.x,180,'input never teleports sprites');
});

test('long device/compositor delay expires only cooldown, not the bounded position integration', () => {
  const b={...spawnParticle('bubbles',360,800,true,rnd),x:180,y:200,vx:0,vy:0,phase:0,flutter:0};
  reactBubblesToPointer([b],90,200,90,200,false,100);
  moveBubbles([b],0,5,NaN,NaN,false,5000);
  assert.equal(b.evadeCooldown,0,'real monotonic time not clamped paint delta');
  assert.ok(b.x-180<=240*.09,'a delayed frame cannot catch up accumulated motion');
  reactBubblesToPointer([b],270,200,270,200,false,5001);
  assert.ok(b.reactionX<0);
});

test('both real paint and pointer paths supply monotonic time, without an extra scheduling loop', async()=>{
  const {readFileSync}=await import('node:fs');
  const web=readFileSync(new URL('../web/assets/chat-fx.mjs',import.meta.url),'utf8');
  const native=readFileSync(new URL('../src/renderer/components/StyleFx.tsx',import.meta.url),'utf8');
  assert.match(web,/moveBubbles\(bubbles,[^\n]+prefs\.fast,performance\.now\(\)\)/);
  assert.match(web,/reactBubblesToPointer\(bubbles,[^\n]+prefs\.fast,pointerAt\)/);
  assert.match(native,/moveBubbles\(bubbleParts,[^\n]+fastRef\.current, performance\.now\(\)\)/);
  assert.match(native,/reactBubblesToPointer\(bubbleParts,[^\n]+fastRef\.current,pointerAt\)/);
  assert.match(native,/bubbleParts=Array\.from\([^\n]+\(\)=>spawn\('bubbles',true\)\)/,'scoped initial and replacement sizes agree');
});

test('scoped bubble replacements start at the actual scaled radius and leave no invisible downward escape', () => {
  const b=spawnParticle('bubbles',360,800,false,rnd);
  scaleParticle(b,.72,800,false);
  assert.equal(b.y,800+b.size*2);
  assert.equal(particleOutside(b,360,800),false,'spawn is just outside but valid');
  moveBubbles([b],.033,.033);
  assert.equal(particleOutside(b,360,800),false,'normal replacement enters pane');
  b.y=800+b.size*2-.25;
  reactBubblesToPointer([b],b.x,b.y-80,b.x,b.y-80,true,10);
  assert.ok(b.reactionY>330);
  moveBubbles([b],.033,.033,NaN,NaN,true,11);
  assert.equal(particleOutside(b,360,800),true,'downward escape is replaced promptly');
  const snow=spawnParticle('snow',360,800,false,rnd);
  scaleParticle(snow,.78,800,false);
  assert.equal(snow.y,-snow.size*2);
  assert.equal(particleOutside(snow,360,800),false);
  const seeded=spawnParticle('bubbles',360,800,true,rnd),y=seeded.y;
  scaleParticle(seeded,.72,800,true);
  assert.equal(seeded.y,y,'initial visible seed is not moved');
});

test('suspended bubbles forget their transient cursor impulse and resume normal drift', () => {
  const b={...spawnParticle('bubbles',360,800,true,rnd),x:180,y:200,vx:0,vy:0,phase:0,flutter:0};
  reactBubblesToPointer([b],90,200,90,200,true,100);
  assert.ok(b.reactionX>330&&b.evadeCooldown>0);
  b.squash=.1;
  resetBubbleMotion([b]);
  assert.deepEqual([b.reactionX,b.reactionY,b.evadeCooldown,b.evadeUntil,b.squash],[0,0,0,undefined,0]);
  moveBubbles([b],0,.033,NaN,NaN,true,1000);
  assert.equal(b.x,180);
  reactBubblesToPointer([b],270,200,270,200,true,1001);
  assert.ok(b.reactionX<0,'fresh movement remains responsive');
});

test('native economy is used by global AND scoped effects, with no platform bypass; halt clears motion', async()=>{
  const {readFileSync}=await import('node:fs');
  const native=readFileSync(new URL('../src/renderer/components/StyleFx.tsx',import.meta.url),'utf8');
  assert.match(native,/ambientCanvasBudget\(navigator.hardwareConcurrency/);
  assert.doesNotMatch(native,/desktop\s*\?|particleDpr\(/);
  assert.match(native,/canvas.width = budget.width/);
  assert.match(native,/interval = budget.interval/);
  assert.match(native,/resetBubbleMotion\(bubbleParts\)/);
});

// Drive the exported website entry point, not just its pure physics helpers.
// An isolated deterministic canvas/clock harness substitutes the browser APIs;
// no Firebase session, account or network is needed for this decorative surface.
test('website chat entry schedules bounded economy paints, responds to fast mode and suspends in settings/hidden tabs', async()=>{
  const {mountChatEffects}=await import('../web/assets/chat-fx.mjs');
  const globals=['document','window','navigator','devicePixelRatio','matchMedia','ResizeObserver','MutationObserver','Element','performance','setTimeout','clearTimeout','requestAnimationFrame','cancelAnimationFrame'];
  const saved=new Map(globals.map(key=>[key,Object.getOwnPropertyDescriptor(globalThis,key)]));
  const random=Math.random;
  const assign=(key,value)=>Object.defineProperty(globalThis,key,{configurable:true,writable:true,value});
  const run=fast=>{
    let time=0,painted=[],next=0,tasks=new Map(),settings=false,hidden=false;
    const eventTarget=()=>{
      const listeners=new Map();
      return {
        addEventListener(type,fn){if(!listeners.has(type))listeners.set(type,new Set());listeners.get(type).add(fn);},
        removeEventListener(type,fn){listeners.get(type)?.delete(fn);},
        emit(type,event={}){for(const fn of listeners.get(type)||[]) fn(event);},
      };
    };
    const rect={left:0,top:0,right:1280,bottom:900,width:1280,height:900};
    const chat={...eventTarget(),clientLeft:0,clientTop:0,isConnected:true,getBoundingClientRect:()=>rect,prepend(canvas){canvas.parentElement=this;}};
    const msg={...eventTarget(),isConnected:true,closest:()=>chat,getBoundingClientRect:()=>rect};
    let position=[0,0],canvas;
    const drawContext=tracker=>new Proxy({
      clearRect(){if(tracker)painted.push({time,positions:[]});},
      translate(x,y){position=[x,y];},
      drawImage(){if(tracker)painted.at(-1)?.positions.push(position);},
      createLinearGradient:()=>({addColorStop(){}}),
      createRadialGradient:()=>({addColorStop(){}}),
    },{get(target,key){return target[key]??(()=>{});}});
    const doc={...eventTarget(),body:{},get hidden(){return hidden;},
      querySelector(selector){return selector==='.chat .msgs'?msg:settings?{}:null;},
      createElement(){
        const track=!canvas;
        const el={style:{},hidden:false,parentElement:null,setAttribute(){},getContext:()=>drawContext(track),remove(){this.parentElement=null;}};
        if(track)canvas=el;return el;
      }};
    const win={...eventTarget(),visualViewport:eventTarget()},media={...eventTarget(),matches:false};
    const observer=class {observe(){} disconnect(){}};
    const queue=(fn,at)=>{const id=++next;tasks.set(id,{fn,at});return id;};
    const advance=end=>{
      for(let limit=0;limit<2000;limit++){
        const [id,task]=[...tasks.entries()].sort((a,b)=>a[1].at-b[1].at)[0]??[];
        if(!task||task.at>end){time=end;return;}
        time=task.at;tasks.delete(id);task.fn();
      }
      throw Error('unbounded scheduling');
    };
    assign('document',doc);assign('window',win);assign('navigator',{hardwareConcurrency:4,deviceMemory:4});
    assign('devicePixelRatio',3);assign('matchMedia',()=>media);assign('ResizeObserver',observer);assign('MutationObserver',observer);
    assign('Element',class {});
    assign('performance',{now:()=>time});
    assign('setTimeout',(fn,delay=0)=>queue(fn,time+Math.max(0,delay)));
    assign('clearTimeout',id=>tasks.delete(id));
    assign('requestAnimationFrame',fn=>queue(()=>fn(time),(Math.floor(time/(1000/120))+1)*(1000/120)));
    assign('cancelAnimationFrame',id=>tasks.delete(id));
    let state=17;
    Math.random=()=>{state=(state*1664525+1013904223)>>>0;return state/2**32;};
    const refresh=mountChatEffects(()=>({base:null,bubbles:true,theme:'glass',light:false,accent:'',speed:1,fast}));
    try{
      advance(20);
      assert.ok(canvas.parentElement===chat&&!canvas.hidden);
      assert.ok(canvas.width*canvas.height<=500_000,'actual canvas backing store respects weak-device budget');
      const first=painted.find(f=>f.positions.length);
      assert.ok(first&&first.positions.length<=23&&first.positions.length>0,'actual drawn bubble count is bounded');
      const [x,y]=first.positions[0];
      // Aim from outside the bubble's center, with an ordinary passive mouse event.
      const pointerX=Math.max(0,Math.min(rect.right,x-52));
      win.emit('pointermove',{pointerId:1,pointerType:'mouse',buttons:0,isPrimary:true,clientX:pointerX,clientY:y});
      advance(100);
      const later=painted.filter(f=>f.positions.length).at(-1);
      const movement=later.positions[0][0]-x;
      advance(500);
      const frames=painted.filter(f=>f.positions.length);
      for(let i=1;i<frames.length;i++)assert.ok(frames[i].time-frames[i-1].time>=39.5-1e-6,'never exceed economic paint target');
      assert.ok(tasks.size<=1,'one paint scheduler only');
      settings=true;refresh();advance(520);
      assert.equal(canvas.parentElement,null);assert.equal(tasks.size,0);
      settings=false;refresh();advance(560);
      assert.equal(canvas.parentElement,chat);
      hidden=true;doc.emit('visibilitychange');advance(580);
      assert.equal(canvas.parentElement,null);assert.equal(tasks.size,0);
      return movement;
    }finally{win.tcFxDispose();assert.equal(tasks.size,0);}
  };
  try{
    const normal=run(false),fast=run(true);
    assert.ok(normal>0&&fast>normal*1.4,`actual website canvas motion: normal ${normal}, fast ${fast}`);
  }finally{
    Math.random=random;
    for(const [key,descriptor] of saved) {
      if(descriptor)Object.defineProperty(globalThis,key,descriptor);else delete globalThis[key];
    }
  }
});

test('manual web economy uses the constrained rendering budget without weakening hardware default',async()=>{
 const {chatFxBudget}=await import('../web/assets/chat-fx.mjs');
 const active=chatFxBudget(1920,1080,2,16,16,false,true);
 const weak=chatFxBudget(1920,1080,2,4,4,false,false);
 const regular=chatFxBudget(1920,1080,2,16,16,false,false);
 assert.deepEqual(active,weak);assert.equal(active.interval,42);assert.ok(active.density<regular.density);
});
