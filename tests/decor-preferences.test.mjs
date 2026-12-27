import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {COMMON_DECOR_CHOICES,WEB_DECOR_CHOICES,readDecorChoice,writeDecorChoice,resolveDecoration,nativeLegacyDecoration,webLegacyDecoration,staticWebWall,CHAT_BACKGROUND_CHOICES,chatBackground,liveWallpaperEnabled,writeLiveWallpaper} from '../web/assets/decor-preferences.mjs';
test('each theme remembers its independent native/off/effect choice without changing selected theme',()=>{
  let map=writeDecorChoice({},'winter','bubbles');
  map=writeDecorChoice(map,'autumn','off');
  map=writeDecorChoice(map,'glass','snow');
  assert.equal(resolveDecoration(readDecorChoice(map,'winter'),'snow'),'bubbles');
  assert.equal(resolveDecoration(readDecorChoice(map,'autumn'),'leaves'),null);
  assert.equal(resolveDecoration(readDecorChoice(map,'glass'),null),'snow');
  assert.equal(resolveDecoration(readDecorChoice(map,'anime'),'petals'),'petals');
  assert.deepEqual(Object.keys(map).sort(),['autumn','glass','winter']);
  assert.deepEqual(COMMON_DECOR_CHOICES,['native','off','bubbles','snow','leaves','petals','matrix']);
});
test('existing bubble and wallpaper selections migrate as defaults without rewriting theme art',()=>{
  assert.equal(nativeLegacyDecoration('on'),'bubbles');
  assert.equal(readDecorChoice({},'classic',nativeLegacyDecoration('on')),'bubbles');
  assert.equal(readDecorChoice({winter:'off'},'winter',nativeLegacyDecoration('on')),'off');
  for(const old of ['stars','particles','bubbles']){
    assert.equal(webLegacyDecoration(old),old);assert.equal(staticWebWall(old),'theme');
  }
  for(const wall of ['theme','image','none','dots','grid','aurora'])assert.equal(staticWebWall(wall),wall);
  assert.equal(resolveDecoration('stars',null,false),null);
  assert.equal(resolveDecoration('particles',null,true),'particles');
  assert.ok(WEB_DECOR_CHOICES.includes('stars'));
});
test('malformed prototype, invalid values and unavailable renderer kinds fail to safe defaults',()=>{
  const inherited=Object.create({winter:'off'});
  assert.equal(readDecorChoice(inherited,'winter'),'native');
  assert.equal(readDecorChoice({winter:'unavailable'},'winter'),'native');
  assert.deepEqual(writeDecorChoice(JSON.parse('{"__proto__":"off","constructor":"off","winter":"stars","anime":"petals"}'),'classic','bubbles'),{anime:'petals',classic:'bubbles'});
});
test('web chat background and native live wallpaper are independent, legacy explicit images stay',()=>{
  assert.deepEqual(CHAT_BACKGROUND_CHOICES,['bubbles','aurora','grid','none','dots']);
  assert.equal(chatBackground('theme','bubbles'),'bubbles');
  assert.equal(chatBackground('none','bubbles'),'none');
  assert.equal(chatBackground('image','bubbles'),'image');
  assert.equal(chatBackground('theme','native'),'none');
  assert.equal(liveWallpaperEnabled({},'winter','off'),false);
  let live=writeLiveWallpaper({},'winter',true);
  assert.equal(liveWallpaperEnabled(live,'winter','off'),true);
  assert.equal(liveWallpaperEnabled(live,'autumn','off'),false);
  live=writeLiveWallpaper(live,'matrix',false);
  assert.equal(liveWallpaperEnabled(live,'matrix','native'),false);
  assert.equal(liveWallpaperEnabled(Object.create({matrix:false}),'matrix','native'),true);
  assert.deepEqual(writeLiveWallpaper(JSON.parse('{"__proto__":true,"constructor":true,"winter":true}'),'glass',false),{winter:true,glass:false});
});
test('web uses a single scoped chat canvas, five background tiles and independent native toggle',()=>{
  const web=readFileSync(new URL('../web/assets/chat-tc2.js',import.meta.url),'utf8');
  const fx=readFileSync(new URL('../web/assets/chat-fx.mjs',import.meta.url),'utf8');
  assert.match(web,/function TcNativeSwitch/);assert.match(web,/type:'checkbox',role:'switch'/);
  assert.match(web,/const tcBubbles=\(\)=>tcUi.wall==='bubbles'/);
  assert.match(web,/CHAT_BACKGROUND_CHOICES.map/);
  assert.match(web,/TcLiveWallpaper/);
  assert.doesNotMatch(web,/TcDecorationPicker/);
  assert.doesNotMatch(web,/TC_THEME_FX = \{[^}]*bubbles:/);
  assert.equal((fx.match(/createElement\('canvas'\)/g)||[]).length,1);
  assert.match(fx,/parent.prepend\(canvas\)/);
  assert.match(fx,/document.querySelector\('.chat .msgs'\)/);
  assert.match(fx,/timer=setTimeout/);
  assert.match(fx,/cancelAnimationFrame\(raf\)/);
});
test('admin marker does not widen any privileged gate or ordinary connection',()=>{
  const settings=readFileSync(new URL('../src/renderer/pages/Settings.tsx',import.meta.url),'utf8');
  assert.match(settings,/showTurn=T.isAdmin\|\|T.needsVerify/);
  assert.match(settings,/\{showTurn&&<Fold title="Сеть звонков \(TURN\)"[^\n]*? adminOnly><TurnSection \/>/);
  assert.match(readFileSync(new URL('../src/renderer/components/Fold.tsx',import.meta.url),'utf8'),/props\.adminOnly&&<AdminBadge\/>/);
  assert.match(settings,/activeGroup==='admin'&&T.isAdmin/);
  for(const title of ['Управление аккаунтами','ПИН-код и доступ','Пранки'])assert.match(settings,new RegExp('title="'+title+'" adminOnly'));
  assert.doesNotMatch(settings,/title="Подключение" adminOnly/);
});

test('none removes only the extra chat pattern, static theme scene still honors its own toggle',()=>{
  const css=readFileSync(new URL('../web/assets/theme-scenes.css',import.meta.url),'utf8');
  assert.match(css,/html\[data-scene=on\]\[data-wall\]:not\(\[data-wall=image\]\) .chat::after/);
  assert.doesNotMatch(css,/:not\(\[data-wall=none\]\)/);
  assert.match(css,/html\[data-theme=bubbles\]/);
  assert.equal(chatBackground('none','native'),'none');
});
