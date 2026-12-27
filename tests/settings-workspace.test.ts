import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {settingsGroups} from '../src/renderer/pages/settingsGroups';
const settings=readFileSync('src/renderer/pages/Settings.tsx','utf8');
const css=readFileSync('src/renderer/styles/settings-page.css','utf8');
test('settings keeps the existing groups and accessible, responsive navigation without new preferences',()=>{
  assert.deepEqual(settingsGroups(false).map(g=>g.id),['account','game','appearance','communication','system']);
  assert.deepEqual(settingsGroups(true).map(g=>g.id),['account','game','appearance','communication','system','admin']);
  assert.match(settings,/aria-pressed=\{activeGroup===item\.id\} aria-controls="launcher-settings-panel"/);
  assert.match(settings,/id="launcher-settings-panel" aria-labelledby="launcher-settings-heading"/);
  assert.match(css,/min-height: 44px/);assert.match(css,/@container launcher-settings \(min-width: 780px\)/);
  assert.match(css,/focus-visible/);assert(!css.includes('--overlay-fill'));
});
test('common Minecraft controls stay visible while advanced controls retain their original callbacks',()=>{
  const game=settings.slice(settings.indexOf("activeGroup==='game'"),settings.indexOf("activeGroup==='appearance'"));
  assert.match(game,/<Fold title="Оперативная память" defaultOpen>/);
  assert.match(game,/<Fold title="Моды лаунчера" defaultOpen>/);
  for(const name of ['Java','Папка сборок','Перенос управления'])assert.match(game,new RegExp(`<Fold title="${name}" hint="[^"]+">`));
  for(const marker of ['ramMb: ram','javaPath: javaPath.trim()','window.timor.system.pickJava()','window.timor.system.pickFolder(','window.timor.java.detect()','autoMods:checked','baseInstanceId: id || null','autoTransfer:checked','{ transferParts }'])assert(settings.includes(marker),marker);
});
test('independent decorations and privileged sections keep existing guards, permission requests remain explicit',()=>{
  assert.match(settings,/<Fold title="Тема и стиль" defaultOpen>/);
  assert.match(settings,/<Fold title="Фон и эффекты" defaultOpen><MotionSection\/><DecorationSettings style=\{s.style\}\/>/);
  assert.match(settings,/const showTurn=T\.isAdmin\|\|T\.needsVerify/);
  assert.match(settings,/\{showTurn&&<Fold title="Сеть звонков \(TURN\)"[\s\S]*?defaultOpen=\{T\.needsVerify\} adminOnly><TurnSection \/>/);
  assert.match(settings,/activeGroup==='admin'&&T\.isAdmin/);
  assert.match(settings,/<Fold title="Управление аккаунтами" adminOnly hint="Поиск и доступ">\s*<AccountManager \/>/);
  assert.match(settings,/<details className="settings-advanced">[\s\S]*?onClick=\{\(\) => refresh\(true\)\}[\s\S]*?onClick=\{\(\) => refresh\(false, true\)\}/);
});
