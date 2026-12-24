import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {holidaySeason,holidayVariant,holidayRefreshDelay,holidayGarlandEnabled,setHolidayGarlandEnabled,HOLIDAY_KEY} from '../web/assets/holiday-garland.mjs';
test('season begins December 1 and ends after the whole of January in local device calendar',()=>{
  assert.equal(holidayVariant(new Date(2026,10,30,23,59,59,999)),null);
  assert.equal(holidaySeason(new Date(2026,11,1)),2026);
  assert.equal(holidayVariant(new Date(2026,11,1)),'classic');
  assert.equal(holidayVariant(new Date(2027,0,31,23,59,59,999)),'classic');
  assert.equal(holidayVariant(new Date(2027,1,1)),null);
  assert.equal(holidayVariant(new Date(NaN)),null);
});
test('five distinct variants rotate between winter seasons, not at Jan 1; wrap in both directions',()=>{
  const variants=Array.from({length:5},(_,i)=>holidayVariant(new Date(2026+i,11,1)));
  assert.deepEqual(variants,['classic','warm','frost','jewel','candy']);
  for(let y=2021;y<=2040;y++){
    assert.equal(holidayVariant(new Date(y,11,31,23,59,59)),holidayVariant(new Date(y+1,0,1)));
    assert.notEqual(holidayVariant(new Date(y,11,1)),holidayVariant(new Date(y+1,11,1)));
    assert.equal(holidayVariant(new Date(y,11,1)),holidayVariant(new Date(y+5,11,1)));
  }
});
test('refresh is bounded, scheduled just after the next local midnight',()=>{
  assert.equal(holidayRefreshDelay(new Date(2026,11,1,12)),60000);
  assert.equal(holidayRefreshDelay(new Date(2026,10,30,23,59,59,990)),30);
  assert.equal(holidayRefreshDelay(new Date(2027,0,31,23,59,59,990)),30);
});
test('opt-out is local and survives read/write-blocked storage in the same session',()=>{
  const old=Object.getOwnPropertyDescriptor(globalThis,'localStorage');const data=new Map();
  try{
    Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v)}});
    setHolidayGarlandEnabled(false);assert.equal(data.get(HOLIDAY_KEY),'off');assert.equal(holidayGarlandEnabled(),false);
    setHolidayGarlandEnabled(true);assert.equal(holidayGarlandEnabled(),true);
    Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:()=>null,setItem:()=>{throw Error('disabled');}}});
    setHolidayGarlandEnabled(false);assert.equal(holidayGarlandEnabled(),false);
    setHolidayGarlandEnabled(true);assert.equal(holidayGarlandEnabled(),true);
  }finally{if(old)Object.defineProperty(globalThis,'localStorage',old);else delete globalThis.localStorage;}
});
test('surface imports, safe-area/non-interactive rules, bounded glow and reduced motion',()=>{
  const css=readFileSync(new URL('../web/assets/holiday-garland.css',import.meta.url),'utf8');
  assert.match(css,/height:13px/);assert.match(css,/safe-area-inset-top/);assert.match(css,/pointer-events:none!important/);
  assert.match(css,/right:144px/);assert.match(css,/prefers-reduced-motion:reduce/);assert.match(css,/data-holiday-motion="off"/);assert.match(css,/data-motion="off"/);
  assert.match(css,/html\[data-theme="light"\]/);assert.doesNotMatch(css,/filter:blur|position:sticky/);
  for(const path of ['../src/renderer/main.tsx','../src/mobile/main.tsx','../web/assets/chat-tc2.js'])assert.match(readFileSync(new URL(path,import.meta.url),'utf8'),/mountHolidayGarland\(/);
});

test('soft staggered garland has visible contrast, no strobe, and honors ambient pause',()=>{
 const css=readFileSync(new URL('../web/assets/holiday-garland.css',import.meta.url),'utf8');
 assert.match(css,/animation:holiday-glow 4\.8s ease-in-out infinite/);
 assert.match(css,/@keyframes holiday-glow \{ 0%,100% \{ opacity:\.34; \} 42%,58% \{ opacity:1;/);
 assert.equal([...css.matchAll(/animation-delay:(-?[\d.]+)s/g)].length,4);
 assert.match(css,/data-ambient-active="off"/);
});
