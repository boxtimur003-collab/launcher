import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { reconcileMobileMessages } from '../src/shared/mobileMessageRows';

const msg = (id: string, pending = false) => ({ id, pending });
const rows = (...ids: string[]) => ids.map(id => ({ message: msg(id), exiting: false }));
const mark = (list: ReturnType<typeof rows>) => list.map(r => [r.message.id, r.exiting]);

test('Android: removed messages remain in place only until their exit animation', () => {
  const prior = rows('a','b','c','d');
  const current = [msg('a'),msg('c'),msg('e')];
  const result = reconcileMobileMessages(prior, current, current, true);
  assert.deepEqual(mark(result), [['a',false],['b',true],['c',false],['d',true],['e',false]]);
  const newer = [...current, msg('f')];
  assert.deepEqual(mark(reconcileMobileMessages(result,newer,newer,true)),[
    ['a',false],['b',true],['c',false],['d',true],['e',false],['f',false],
  ]);
});

test('Android: paging, optimistic sends, recovery and reduced motion never create phantom deletions', () => {
  const all=[msg('a'),msg('b'),msg('c')];
  assert.deepEqual(mark(reconcileMobileMessages(rows('a','b'),all.slice(1),all,true)),[['b',false],['c',false]]);
  assert.deepEqual(mark(reconcileMobileMessages([{message:msg('pending',true),exiting:false}],all,all,true)),[['a',false],['b',false],['c',false]]);
  assert.deepEqual(mark(reconcileMobileMessages([{message:msg('a'),exiting:true}],all,all,true)),[['a',false],['b',false],['c',false]]);
  assert.deepEqual(mark(reconcileMobileMessages(rows('x'),all,all,false)),[['a',false],['b',false],['c',false]]);
});

test('Android entry wires mobile menu, compact bubble style and retained rows rather than desktop direct actions', () => {
  const app=readFileSync('src/mobile/App.tsx','utf8');
  const shared=readFileSync('src/renderer/components/chatBits.tsx','utf8');
  assert.match(app, /useAnimatedMobileMessages\(chat, list, count\)/);
  assert.match(app, /<MessageRow\s+mobile\s+removing=\{exiting\}/);
  assert.match(app, /ownNew\(last\.id\)/);
  assert.match(shared, /props\.mobile \? mobilePress : \{\}/);
  assert.match(shared, /<MobileMessageMenu/);
  assert.match(readFileSync('src/mobile/main.tsx','utf8'), /import '\.\/chatMenu\.css'/);
});
