import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {CHAT_BACKGROUND_CHOICES,chatBackground,createLocalDecorValue,liveWallpaperEnabled,restoreWebChatPreferences,writeLiveWallpaper} from '../web/assets/decor-preferences.mjs';

const makeStorage=()=>{
  const values=new Map();let rejectRead=false,rejectWrite=false;
  return {values,setReadFailure:x=>rejectRead=x,setWriteFailure:x=>rejectWrite=x,
    getItem:key=>{if(rejectRead)throw Error('disabled read');return values.get(key)??null;},
    setItem:(key,value)=>{if(rejectWrite)throw Error('disabled write');values.set(key,value);}};
};
const wallStore=s=>createLocalDecorValue(()=>s,'wall',raw=>CHAT_BACKGROUND_CHOICES.includes(raw)?raw:undefined,x=>x);
const fastStore=s=>createLocalDecorValue(()=>s,'fast',raw=>raw==='true'?true:raw==='false'?false:undefined,String);
const liveStore=s=>createLocalDecorValue(()=>s,'live',raw=>{
  if(raw===null)return undefined;
  try{const x=JSON.parse(raw);return x&&typeof x==='object'&&!Array.isArray(x)?writeLiveWallpaper(x,null,null):undefined;}catch{return undefined;}
},JSON.stringify);

test('successful writes follow latest same-origin storage across renderer windows',()=>{
  const s=makeStorage(),a=wallStore(s),b=wallStore(s);
  a.set('bubbles');assert.equal(b.get('none'),'bubbles');
  b.set('grid');assert.equal(a.get('none'),'grid');
  a.set('none');assert.equal(b.get('bubbles'),'none');
});
test('failed write retains only session selection; a later successful write restores synchronization',()=>{
  const s=makeStorage(),a=wallStore(s),b=wallStore(s);
  a.set('grid');s.setWriteFailure(true);
  a.set('dots');assert.equal(a.get('none'),'dots');assert.equal(b.get('none'),'grid');
  assert.equal(a.ensure('bubbles'),false);assert.equal(a.get('none'),'dots');
  s.setWriteFailure(false);a.set('aurora');b.set('none');
  assert.equal(a.get('grid'),'none');
});
test('read failure retains last accepted value rather than theme fallback; successful read resumes',()=>{
  const s=makeStorage(),a=wallStore(s);a.set('grid');
  s.setReadFailure(true);assert.equal(a.get('bubbles'),'grid');
  s.setReadFailure(false);s.values.set('wall','dots');assert.equal(a.get('bubbles'),'dots');
});
test('migration never writes over a value whose storage read failed',()=>{
  const s=makeStorage(),a=wallStore(s);s.values.set('wall','dots');s.setReadFailure(true);
  assert.equal(a.ensure('bubbles'),true);
  assert.equal(s.values.get('wall'),'dots');
  assert.equal(a.get('none'),'bubbles');
  s.setReadFailure(false);assert.equal(a.get('none'),'dots');
  assert.equal(a.ensure('grid'),false);
});
test('malformed or missing global background migrates once from loaded theme, not on theme change',()=>{
  const s=makeStorage(),a=wallStore(s);s.values.set('wall','invalid');
  assert.equal(a.ensure(chatBackground(undefined,'bubbles')),true);
  assert.equal(s.values.get('wall'),'bubbles');
  assert.equal(a.ensure(chatBackground(undefined,'native')),false);
  assert.equal(a.get('none'),'bubbles');
  const b=wallStore(s);assert.equal(b.get('none'),'bubbles');
  b.set('none');assert.equal(a.ensure('bubbles'),false);assert.equal(a.get('bubbles'),'none');
});
test('global chat and reaction speed independent of per-theme live wallpaper',()=>{
  const s=makeStorage(),wall=wallStore(s),fast=fastStore(s),live=liveStore(s);
  wall.set('bubbles');fast.set(true);live.set(writeLiveWallpaper(live.get({}),'winter',false));
  live.set(writeLiveWallpaper(live.get({}),'matrix',true));
  assert.equal(wall.get('none'),'bubbles');assert.equal(fast.get(false),true);
  assert.equal(liveWallpaperEnabled(live.get({}),'winter','native'),false);
  assert.equal(liveWallpaperEnabled(live.get({}),'matrix','off'),true);
  wall.set('dots');assert.deepEqual(live.get({}),{winter:false,matrix:true});
  const otherFast=fastStore(s);otherFast.set(false);assert.equal(fast.get(true),false);
});
const defaults={v:5,theme:'glass',font:'m',round:'pill',accent:'',wall:'none',scene:true,msgSound:true,decorationDefault:'native',decorationByTheme:{},liveByTheme:{}};
const themes={glass:[],autumn:[],snow:[],bubbles:[],matrix:[]};
test('old valid web settings migrate without resetting palette, typography, explicit background or unrelated flags',()=>{
  const old={v:4,theme:'autumn',font:'l',round:'sharp',accent:'#334455',wall:'image',scene:false,msgSound:false,decorationByTheme:{autumn:'off',snow:'bubbles'},liveByTheme:{matrix:false}};
  const next=restoreWebChatPreferences(old,defaults,themes);
  assert.deepEqual({v:next.v,theme:next.theme,font:next.font,round:next.round,accent:next.accent,wall:next.wall,scene:next.scene,msgSound:next.msgSound},{v:5,theme:'autumn',font:'l',round:'sharp',accent:'#334455',wall:'image',scene:false,msgSound:false});
  assert.deepEqual(next.liveByTheme,{matrix:false,autumn:false});
  assert.equal(restoreWebChatPreferences(next,defaults,themes).wall,'image');
});
test('legacy bubbles migrate to global wall; theme switching and live toggle do not mix choices',()=>{
  const legacy=restoreWebChatPreferences({v:4,theme:'autumn',wall:'theme',decorationByTheme:{autumn:'bubbles'}},defaults,themes);
  assert.equal(legacy.theme,'autumn');assert.equal(legacy.wall,'bubbles');
  const next=restoreWebChatPreferences({...legacy,theme:'snow',liveByTheme:writeLiveWallpaper(legacy.liveByTheme,'snow',false)},defaults,themes);
  assert.equal(next.wall,'bubbles');assert.equal(next.liveByTheme.snow,false);
  const none=restoreWebChatPreferences({...next,wall:'none'},defaults,themes);
  assert.equal(none.wall,'none');assert.equal(none.liveByTheme.snow,false);
});
test('invalid web appearance keys normalize without accepting unknown theme or CSS',()=>{
  const next=restoreWebChatPreferences({v:4,theme:'constructor',font:'bad',round:'bad',accent:'url(x)',wall:'invalid',decorationByTheme:{__proto__:true},liveByTheme:{constructor:true}},defaults,themes);
  assert.equal(next.theme,'glass');assert.equal(next.wall,'none');assert.equal(next.font,'m');assert.equal(next.round,'pill');assert.equal(next.accent,'');
  assert.equal(Object.hasOwn(next.liveByTheme,'constructor'),false);
});
test('actual renderer hooks and web boot wiring use independent store and migration',()=>{
  const native=readFileSync(new URL('../src/renderer/bubblePreference.ts',import.meta.url),'utf8');
  const web=readFileSync(new URL('../web/assets/chat-tc2.js',import.meta.url),'utf8');
  assert.match(native,/chatValue\.ensure\(legacyChat\(style\)\)/);
  assert.match(native,/chatFastValue\.ensure\(getFastBubbles\(style\)\)/);
  assert.match(native,/liveValue\.set\(writeLiveWallpaper\(liveMap\(\),style,enabled\)\)/);
  assert.match(web,/tcUi=restoreWebChatPreferences\(saved,TC_DEF,TC_THEMES\)/);
  assert.doesNotMatch(web,/saved\.v!==5\)Object\.assign\(tcUi/);
});

test('manual economy survives web reload and theme switching without altering unrelated preferences',()=>{
 const next=restoreWebChatPreferences({theme:'autumn',wall:'bubbles',fxEconomy:true,fastBubbles:true,msgSound:false},defaults,themes);
 assert.equal(next.fxEconomy,true);assert.equal(next.wall,'bubbles');assert.equal(next.msgSound,false);assert.equal(next.fastBubbles,true);
 assert.equal(restoreWebChatPreferences({...next,theme:'matrix'},defaults,themes).fxEconomy,true);
 assert.equal(restoreWebChatPreferences({fxEconomy:'true'},defaults,themes).fxEconomy,false);
});
