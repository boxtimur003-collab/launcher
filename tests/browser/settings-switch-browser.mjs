/** Run on a local Chromium executable only: CHROMIUM=/path/to/chrome node tests/browser/settings-switch-browser.mjs */
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import {mkdtemp,rm,writeFile,readFile} from 'node:fs/promises';
import {build} from 'esbuild';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const binary=process.env.CHROMIUM;if(!binary)throw Error('Set CHROMIUM to a local Chromium executable.');
const profile=await mkdtemp(join(tmpdir(),'settings-switch-browser-'));
const fixtureUrl=new URL('../../scripts/settings-switch-fixture.tsx',import.meta.url),fixture=await readFile(fixtureUrl,'utf8');
const web=await readFile(new URL('../../web/assets/chat-tc2.js',import.meta.url),'utf8');
const webSwitch=web.slice(web.indexOf('const TC_SETTING_GLYPHS='),web.indexOf('function TcSwitch('));
const registryStart=web.indexOf('const TcIc = {}'),registryEnd=web.indexOf('\n\n',registryStart);
const registry=web.slice(registryStart,registryEnd);
// Reuse the web bundle's literal Lucide node arrays, with the same SVG defaults for the fixture.
const nnSource=`function nn(_name,nodes){return ({size=24,strokeWidth=2,...props})=>tcH('svg',{width:size,height:size,viewBox:'0 0 24 24',fill:'none',stroke:'currentColor',strokeWidth,strokeLinecap:'round',strokeLinejoin:'round',...props},nodes.map(([tag,a])=>tcH(tag,a)));}`;
const combined=fixture.replace('const checks:string[]=',nnSource+'\n'+registry+'\n'+webSwitch+'\nconst checks:string[]=');
await build({stdin:{contents:combined,resolveDir:new URL('.',fixtureUrl).pathname,sourcefile:'settings-switch-fixture.tsx',loader:'tsx'},outfile:join(profile,'fixture.js'),bundle:true,platform:'browser',format:'iife',jsx:'automatic'});
const css=['../../src/renderer/styles/tokens.css','../../src/renderer/styles/app.css','../../src/renderer/styles/styles.css','../../web/assets/setting-switch.css','../../web/assets/setting-row-icons.css'].map(name=>'<link rel="stylesheet" href="'+new URL(name,import.meta.url).href+'">').join('');
await writeFile(join(profile,'fixture.html'),'<!doctype html><html data-theme="dark"><head><meta charset="utf-8">'+css+'</head><body><div id="root"></div><pre id="results" style="position:fixed;left:-10000px"></pre><script src="fixture.js"></script></body></html>');
const chrome=spawn(binary,['--headless','--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--no-zygote','--single-process','--allow-file-access-from-files','--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],{stdio:['ignore','ignore','pipe']});
try {
 const endpoint=await new Promise((resolve,reject)=>{
  const timer=setTimeout(()=>reject(Error('Chromium startup timed out')),15000);let acc='';
  chrome.stderr.on('data',data=>{acc+=data;const match=acc.match(/DevTools listening on (ws:\/\/[^\s]+)/);if(match){clearTimeout(timer);resolve(match[1]);}});
  chrome.once('exit',code=>{clearTimeout(timer);reject(Error('Chromium exited '+code));});
 });
 const root=new URL(endpoint);const pages=await (await fetch('http://'+root.host+'/json/list')).json();
 const ws=new WebSocket(pages.find(p=>p.type==='page').webSocketDebuggerUrl);
 await new Promise((resolve,reject)=>{ws.addEventListener('open',resolve,{once:true});ws.addEventListener('error',reject,{once:true});});
 let id=0;const pending=new Map();
 ws.addEventListener('message',e=>{const m=JSON.parse(e.data),p=pending.get(m.id);if(p){pending.delete(m.id);if(m.error)p.reject(Error(m.error.message));else p.resolve(m.result);}});
 const send=(method,params={})=>new Promise((resolve,reject)=>{const n=++id;pending.set(n,{resolve,reject});ws.send(JSON.stringify({id:n,method,params}));});
 const sleep=ms=>new Promise(r=>setTimeout(r,ms));
 await send('Page.enable');await send('Runtime.enable');
 for(const [w,h] of [[320,720],[375,812],[980,640],[1366,800]]){
  await send('Emulation.setDeviceMetricsOverride',{width:w,height:h,mobile:false,deviceScaleFactor:1});
  await send('Page.navigate',{url:'file://'+join(profile,'fixture.html')+'?width='+w});
  let row;
  for(let n=0;n<40;n++){await sleep(100);const raw=await send('Runtime.evaluate',{expression:"document.getElementById('results')?.textContent||''",returnByValue:true});if(raw.result.value){row=JSON.parse(raw.result.value);break;}}
  assert.ok(row,'fixture timed out');assert.equal(row.width,w);assert.equal(row.height,h);assert.equal(row.pass,true,JSON.stringify(row));for(const surface of ['native','web']){
    await send('Runtime.evaluate',{expression:"document.querySelector("+JSON.stringify('[data-case="'+surface+'"] input')+").focus()"});
    await send('Input.dispatchKeyEvent',{type:'keyDown',key:' ',code:'Space',windowsVirtualKeyCode:32,nativeVirtualKeyCode:32});
    await send('Input.dispatchKeyEvent',{type:'keyUp',key:' ',code:'Space',windowsVirtualKeyCode:32,nativeVirtualKeyCode:32});
    await sleep(100);
    const check=await send('Runtime.evaluate',{expression:"document.querySelector("+JSON.stringify('[data-case="'+surface+'"] input')+").checked",returnByValue:true});
    assert.equal(check.result.value,true,'keyboard activation '+surface);
  }
  console.log('PASS',w+'x'+h,(row.checks+2)+' checks');
 }
 ws.close();
}finally{chrome.kill('SIGTERM');await new Promise(r=>setTimeout(r,150));await rm(profile,{recursive:true,force:true});}
