import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {COMMON_DECOR_CHOICES,WEB_DECOR_CHOICES,readDecorChoice,writeDecorChoice,resolveDecoration,nativeLegacyDecoration,webLegacyDecoration,staticWebWall} from '../web/assets/decor-preferences.mjs';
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
test('web settings use one effect engine, native switches and separate static wall choices',()=>{
  const web=readFileSync(new URL('../web/assets/chat-tc2.js',import.meta.url),'utf8');
  assert.match(web,/function TcNativeSwitch/);assert.match(web,/type:'checkbox',role:'switch'/);
  assert.match(web,/tcWallEffect=\(\)=>\{const v=tcCurrentDecoration\(\);return TC_FX.includes\(v\)\?v:''/);
  assert.match(web,/tcThemeEffect=\(\)=>\{const v=tcCurrentDecoration\(\);return v&&!TC_FX.includes\(v\)\?v:''/);
  assert.match(web,/staticWebWall\(tcUi.wall\)/);
  assert.match(web,/decorationByTheme:writeDecorChoice/);
});
test('admin marker does not widen any privileged gate or ordinary connection',()=>{
  const settings=readFileSync(new URL('../src/renderer/pages/Settings.tsx',import.meta.url),'utf8');
  assert.match(settings,/showTurn=T.isAdmin\|\|T.needsVerify/);
  assert.match(settings,/\{showTurn&&[\s\S]*?Сеть звонков \(TURN\).*?<AdminBadge\/>/);
  assert.match(settings,/activeGroup==='admin'&&T.isAdmin/);
  for(const title of ['Управление аккаунтами','ПИН-код и доступ','Пранки'])assert.match(settings,new RegExp('title="'+title+'" adminOnly'));
  assert.doesNotMatch(settings,/title="Подключение" adminOnly/);
});
