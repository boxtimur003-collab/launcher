import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const code = readFileSync('web/assets/chat-tc2.js','utf8');
const css = readFileSync('web/assets/web-ui-polish.css','utf8');
function section(from:string,to:string):string {
  const start=code.indexOf(from),end=code.indexOf(to,start+from.length);
  assert.ok(start>=0&&end>start,from);
  return code.slice(start,end);
}

test('website groups settings with local artwork and keeps permission grants explicit and independent',()=>{
  const settings=section('function TcSettings({ initial','function TcSettingsHost');
  assert.match(settings,/tc-settings-grouped/);
  assert.match(settings,/settings-icons\//);
  assert.match(settings,/tcIsAdmin\(\).*\['pin'/s);
  assert.match(settings,/data-update-site/);
  assert.match(settings,/TcPermissionRows/);
  const permissions=section('async function tcAskDevices(kind)','function TcDiag()');
  assert.match(permissions,/getUserMedia\(\{audio:kind==='microphone',video:kind==='camera'\}\)/);
  assert.match(permissions,/getTracks\(\)\.forEach\(track=>track.stop\(\)\)/);
  const plate=section('function TcAskPlate','function TcAdminDiag');
  assert.match(plate,/Не сейчас/);
  assert.doesNotMatch(plate,/getUserMedia\(|tcAskDevices\(/);
});
test('website context menu includes cancellation, keyboard access and explicit confirmation before deletion',()=>{
  const menu=section('const tcMsgPress=new WeakMap()','function TcChatIcon');
  assert.match(menu,/onPointerMove/);
  assert.match(menu,/Math.hypot/);
  assert.match(menu,/ContextMenu/);
  assert.match(menu,/Удалить сообщение\?/);
  assert.match(menu,/await tcRemoveMessage\(anchor,danger\[2\]\)/);
  assert.match(menu,/Отмена/);
  assert.match(menu,/prefers-reduced-motion/);
  assert.doesNotMatch(menu,/confirm\(/);
  assert.match(css,/\.tc-meta\s*\{[^}]*position:absolute[^}]*right:10px; bottom:7px/);
});
test('website avatar artwork and style are local and invite links retain the existing target',()=>{
  assert.match(code,/from "\.\/default-avatar-art.mjs"/);
  assert.match(code,/tcUserArt\(n.uid\?\?n.name\)/);
  assert.match(code,/src:n.icon\|\|tcGroupArt\(n.id\)/);
  assert.match(code,/href:tcCinemaInvite\(W.text\).link/);
  const index=readFileSync('web/index.html','utf8');
  assert.match(index,/avatar-chat-polish.css/);
  assert.match(index,/web-ui-polish.css/);
});
