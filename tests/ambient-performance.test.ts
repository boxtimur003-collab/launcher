import test from 'node:test';
import assert from 'node:assert/strict';
import { ambientBudget, ambientCanvasBudget, mountAmbientActivity } from '../src/renderer/ambientPerformance';

test('desktop FX backing store is bounded and constrained devices reduce paint and particle budget', () => {
  for (const [w,h] of [[1180,760],[1920,1080],[3840,2160]]) {
    const normal=ambientBudget(8,8,2,w,h);
    const low=ambientBudget(4,4,2,w,h);
    assert.ok(w*h*normal.dpr**2<=1_500_000.01);
    assert.ok(w*h*low.dpr**2<=800_000.01);
    assert.ok(low.delay>normal.delay);
    assert.ok(low.density<normal.density);
  }
  assert.equal(ambientBudget(16,undefined,1,1180,760).constrained,false);
  assert.equal(ambientBudget(16,2,1,1180,760).constrained,true);
});

test('native focus loss suspends ambient effects even if Electron visibility stays visible; focus restores it', () => {
  const win=new EventTarget();
  const doc=new EventTarget() as EventTarget & {hidden:boolean;hasFocus:()=>boolean;documentElement:{dataset:Record<string,string>}};
  let focused=true;
  doc.hidden=false;
  doc.hasFocus=()=>focused;
  doc.documentElement={dataset:{}};
  const dispose=mountAmbientActivity(win, doc);
  assert.equal(doc.documentElement.dataset.ambientActive,'on');
  focused=false;
  win.dispatchEvent(new Event('blur'));
  assert.equal(doc.documentElement.dataset.ambientActive,'off');
  focused=true;
  win.dispatchEvent(new Event('focus'));
  assert.equal(doc.documentElement.dataset.ambientActive,'on');
  doc.hidden=true;
  doc.dispatchEvent(new Event('visibilitychange'));
  assert.equal(doc.documentElement.dataset.ambientActive,'off');
  dispose();
  assert.equal(doc.documentElement.dataset.ambientActive,undefined);
  doc.hidden=false;
  win.dispatchEvent(new Event('focus'));
  assert.equal(doc.documentElement.dataset.ambientActive,undefined);
});

test('native blur always suspends and a one-shot post-focus recheck restores only genuine focus', async () => {
 const win=new EventTarget();let focused=true;const doc=new EventTarget() as EventTarget & {hidden:boolean;hasFocus:()=>boolean;documentElement:{dataset:Record<string,string>}};
 doc.hidden=false;doc.hasFocus=()=>focused;doc.documentElement={dataset:{}};
 const dispose=mountAmbientActivity(win,doc);
 win.dispatchEvent(new Event('blur'));assert.equal(doc.documentElement.dataset.ambientActive,'off');
 await Promise.resolve();assert.equal(doc.documentElement.dataset.ambientActive,'off');
 focused=false;win.dispatchEvent(new Event('focus'));assert.equal(doc.documentElement.dataset.ambientActive,'off');
 focused=true;await Promise.resolve();assert.equal(doc.documentElement.dataset.ambientActive,'on');
 win.dispatchEvent(new Event('focus'));dispose();await Promise.resolve();assert.equal(doc.documentElement.dataset.ambientActive,undefined);
});

test('Windows and Android full-window effects share economy budget; chat uses smaller backing store', () => {
  for (const [w,h] of [[393,852],[1080,2400],[1920,1080],[3840,2160]]) {
    const normal=ambientCanvasBudget(8,8,3,w,h);
    const low=ambientCanvasBudget(4,4,3,w,h);
    const chat=ambientCanvasBudget(4,4,3,w,h,true,true);
    assert.ok(normal.width*normal.height<=1_500_000);
    assert.ok(low.width*low.height<=800_000);
    assert.ok(chat.width*chat.height<=500_000);
    assert.equal(normal.interval,34);assert.equal(low.interval,42);assert.equal(chat.interval,42);
    assert.ok(low.density<normal.density&&chat.density<low.density);
  }
  assert.equal(ambientCanvasBudget(8,2,2,390,800).constrained,true);
});

test('manual decoration economy chooses the constrained budget on powerful devices without changing weak-device safety',()=>{
 const regular=ambientCanvasBudget(16,16,2,1920,1080,true,false,false);
 const manual=ambientCanvasBudget(16,16,2,1920,1080,true,false,true);
 const hardware=ambientCanvasBudget(4,4,2,1920,1080,true,false,false);
 assert.deepEqual(manual,hardware);
 assert.equal(manual.interval,42);assert.ok(manual.density<regular.density);
 assert.ok(manual.width*manual.height<=500_000);
});
