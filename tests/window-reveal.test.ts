import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { revealWindow } from '../src/main/windowReveal';

test('explicit tray return restores, shows and focuses in the native window order',()=>{
  const events:string[]=[];
  let hidden=true,minimized=true,dead=false;
  const win={
    isDestroyed:()=>dead, isMinimized:()=>minimized,isVisible:()=>!hidden,
    restore:()=>{events.push('restore');minimized=false;},show:()=>{events.push('show');hidden=false;},focus:()=>{events.push('focus');}
  };
  revealWindow(win);assert.deepEqual(events,['restore','show','focus']);
  events.length=0;revealWindow(win);assert.deepEqual(events,['focus']);
  events.length=0;hidden=true;revealWindow(win);assert.deepEqual(events,['show','focus']);
  events.length=0;dead=true;revealWindow(win);revealWindow(null);assert.equal(events.length,0);
  dead=false;minimized=true;win.restore=()=>{events.push('restore');dead=true;};revealWindow(win);assert.deepEqual(events,['restore']);
});

test('native explicit reveal is separate from the non-activating incoming ring route',()=>{
  const tray=readFileSync('src/main/tray.ts','utf8'),ipc=readFileSync('src/main/ipc.ts','utf8');
  assert.match(tray,/showMainWindow\(\): void \{\s*revealWindow\(getWin\(\)\);/);
  assert.match(ipc,/handle\('window:show', \(\) => showMainWindow\(\)\)/);
  assert.match(ipc,/handle\('window:ring',[\s\S]*?w\.showInactive\(\)/);
});
