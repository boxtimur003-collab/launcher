import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {CHAT_BACKGROUND_CHOICES,chatBackground,createLocalDecorValue,liveWallpaperEnabled,restoreWebChatPreferences,writeLiveWallpaper,createWebPreferenceStore,webAppearanceReset} from '../web/assets/decor-preferences.mjs';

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
  assert.match(web,/tcUiStore=createWebPreferenceStore\(\(\)=>localStorage,'tc.ui',TC_DEF,TC_THEMES\)/);
  assert.match(web,/tcUi=tcUiStore\.load\(\)/);
  assert.match(web,/tcUi=tcUiStore\.set\(patch\)/);
  assert.match(web,/tcUi=tcUiStore\.refresh\(\);tcApply\(\)/);
  assert.doesNotMatch(web,/saved\.v!==5\)Object\.assign\(tcUi/);
});

test('manual economy survives web reload and theme switching without altering unrelated preferences',()=>{
 const next=restoreWebChatPreferences({theme:'autumn',wall:'bubbles',fxEconomy:true,fastBubbles:true,msgSound:false},defaults,themes);
 assert.equal(next.fxEconomy,true);assert.equal(next.wall,'bubbles');assert.equal(next.msgSound,false);assert.equal(next.fastBubbles,true);
 assert.equal(restoreWebChatPreferences({...next,theme:'matrix'},defaults,themes).fxEconomy,true);
 assert.equal(restoreWebChatPreferences({fxEconomy:'true'},defaults,themes).fxEconomy,false);
});

const browserDefaults={...defaults,ring:true,keys:true,joinMuted:false,msgNotify:true,msgSound:true,msgPreview:true,noise:true,echo:true,agc:true,mirrorCircle:true,fastBubbles:false,fxEconomy:false,fxSpeeds:{}};
const createBrowserPrefs=s=>createWebPreferenceStore(()=>s,'tc.ui',browserDefaults,themes);
const persisted=s=>JSON.parse(s.values.get('tc.ui'));

test('actual web preference store rebases independent local changes from two tabs without relying on storage event timing',()=>{
  const s=makeStorage(),a=createBrowserPrefs(s),b=createBrowserPrefs(s);
  a.load();b.load();
  a.set({wall:'dots',fastBubbles:true});
  // b did not receive any storage event. Changing economy or a different theme
  // must still preserve the wall the user just selected in a.
  b.set({fxEconomy:true,theme:'matrix'});
  assert.equal(persisted(s).wall,'dots');assert.equal(persisted(s).fastBubbles,true);
  a.set({font:'l'});
  const both=b.refresh();assert.equal(both.theme,'matrix');assert.equal(both.font,'l');assert.equal(both.fxEconomy,true);
  a.set(current=>({liveByTheme:writeLiveWallpaper(current.liveByTheme,'autumn',false)}));
  b.set(current=>({liveByTheme:writeLiveWallpaper(current.liveByTheme,'snow',false)}));
  a.set(current=>({fxSpeeds:{...current.fxSpeeds,autumn:.7}}));
  b.set(current=>({fxSpeeds:{...current.fxSpeeds,snow:1.3}}));
  const result=b.refresh();assert.equal(result.liveByTheme.autumn,false);assert.equal(result.liveByTheme.snow,false);
  assert.deepEqual(result.fxSpeeds,{autumn:.7,snow:1.3});assert.equal(result.wall,'dots');
});

test('web settings never write over unread storage; failed local edits stay local until a later explicit successful write',()=>{
  const s=makeStorage(),a=createBrowserPrefs(s),b=createBrowserPrefs(s);
  a.load();b.load();b.set({wall:'grid'});
  s.setReadFailure(true);a.set({wall:'bubbles',fastBubbles:true});
  assert.equal(persisted(s).wall,'grid','successful write is forbidden after failed read');
  s.setReadFailure(false);b.set({msgSound:false,theme:'autumn'});
  const merged=a.refresh();
  assert.equal(merged.wall,'bubbles');assert.equal(merged.fastBubbles,true);
  assert.equal(merged.msgSound,false);assert.equal(merged.theme,'autumn');
  assert.equal(persisted(s).wall,'grid','refresh is read only');
  a.set({fxEconomy:true});
  const result=b.refresh();assert.equal(result.wall,'bubbles');assert.equal(result.fastBubbles,true);
  assert.equal(result.msgSound,false);assert.equal(result.fxEconomy,true);
});

test('failed per-theme web edit rebases only the selected entry when another tab edits a different theme',()=>{
  const s=makeStorage(),a=createBrowserPrefs(s),b=createBrowserPrefs(s);a.load();b.load();
  s.setWriteFailure(true);
  a.set(current=>({liveByTheme:writeLiveWallpaper(current.liveByTheme,'snow',false),fxSpeeds:{...current.fxSpeeds,snow:.8}}));
  assert.equal(persisted(s).liveByTheme.snow,undefined);
  s.setWriteFailure(false);
  b.set(current=>({liveByTheme:writeLiveWallpaper(current.liveByTheme,'autumn',false),fxSpeeds:{...current.fxSpeeds,autumn:1.4}}));
  const merged=a.refresh();
  assert.equal(merged.liveByTheme.snow,false);assert.equal(merged.liveByTheme.autumn,false);
  assert.deepEqual(merged.fxSpeeds,{autumn:1.4,snow:.8});
  a.set({fastBubbles:true});
  assert.equal(persisted(s).liveByTheme.snow,false);assert.equal(persisted(s).liveByTheme.autumn,false);
  assert.deepEqual(persisted(s).fxSpeeds,{autumn:1.4,snow:.8});
});

test('resetting web appearance preserves unrelated call, audio and notification choices',()=>{
  const s=makeStorage(),store=createBrowserPrefs(s);store.load();
  store.set({theme:'autumn',wall:'image',scene:false,font:'s',accent:'#334455',round:'sharp',fastBubbles:true,fxEconomy:true,
    liveByTheme:{autumn:false},fxSpeeds:{autumn:1.4},ring:false,keys:false,joinMuted:true,msgNotify:false,msgSound:false,msgPreview:false,noise:false,echo:false,agc:false,mirrorCircle:false});
  const result=store.set(webAppearanceReset(browserDefaults));
  for(const field of ['ring','keys','msgNotify','msgSound','msgPreview','noise','echo','agc','mirrorCircle'])assert.equal(result[field],false,field);
  assert.equal(result.joinMuted,true);
  assert.equal(result.theme,'glass');assert.equal(result.wall,'none');assert.equal(result.fastBubbles,false);assert.equal(result.fxEconomy,false);
  assert.equal(result.scene,true);assert.equal(result.font,'m');assert.equal(result.round,'pill');assert.deepEqual(result.fxSpeeds,{});
  assert.equal(result.liveByTheme.autumn,undefined);
  assert.equal(Object.hasOwn(webAppearanceReset(browserDefaults),'msgNotify'),false);
});

test('real web entry refreshes open settings across tabs, applies per-theme changes against current storage and resets appearance alone',()=>{
  const web=readFileSync(new URL('../web/assets/chat-tc2.js',import.meta.url),'utf8');
  assert.match(web,/window.addEventListener\('storage',event=>\{[\s\S]*?event.key!=='tc.ui'&&event.key!==null[\s\S]*?tcUi=tcUiStore.refresh\(\);tcApply\(\)/);
  assert.match(web,/window.addEventListener\('tc-ui-change',refresh\)/);
  assert.match(web,/set\(current=>\(\{liveByTheme:writeLiveWallpaper\(current.liveByTheme,theme,enabled\)\}\)\)/);
  assert.match(web,/set\(current=>\(\{fxSpeeds:/);
  assert.match(web,/tcSet\(webAppearanceReset\(TC_DEF\)\); up\(\(x\) => x \+ 1\); \} \}, 'Сбросить оформление'/);
  assert.doesNotMatch(web,/tcSet\(\{ \.\.\.TC_DEF \}\)/);
});

test('native speed control uses the same storage-failure-safe preference mechanism as the chat background',()=>{
  const native=readFileSync(new URL('../src/renderer/bubblePreference.ts',import.meta.url),'utf8');
  assert.match(native,/speedValue=createLocalDecorValue/);
  assert.match(native,/speedValue\.get\(\{\}\)/);
  assert.match(native,/speedValue\.set\(\{\.\.\.speedMap\(\),\[style\]:normalizeFxSpeed\(value\)\}\)/);
  const s=makeStorage(),speed=()=>createLocalDecorValue(()=>s,'speed',raw=>raw?JSON.parse(raw):undefined,JSON.stringify);
  const a=speed(),b=speed();a.set({autumn:.6});s.setWriteFailure(true);
  a.set({...a.get({}),autumn:1.4});
  assert.equal(a.get({}).autumn,1.4);assert.equal(b.get({}).autumn,.6);
  s.setWriteFailure(false);a.set({...a.get({}),autumn:.8});assert.equal(b.get({}).autumn,.8);
});
