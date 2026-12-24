/** Run on a local Chromium executable only: CHROMIUM=/path/to/chrome node tests/browser/holiday-garland-browser.mjs */
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const binary=process.env.CHROMIUM;if(!binary)throw Error('Set CHROMIUM to a local Chromium executable.');
const profile=await mkdtemp(join(tmpdir(),'holiday-browser-'));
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
 for(const [w,h,platform] of [[320,720,'mobile'],[375,812,'web'],[844,390,'mobile'],[768,1024,'web'],[1366,800,'desktop']]){
  await send('Emulation.setDeviceMetricsOverride',{width:w,height:h,mobile:platform==='mobile',deviceScaleFactor:1});
  await send('Page.navigate',{url:new URL('holiday-garland.html?platform='+platform,import.meta.url).href});
  let row;
  for(let n=0;n<40;n++){await sleep(100);const raw=await send('Runtime.evaluate',{expression:"document.getElementById('results')?.textContent||''",returnByValue:true});if(raw.result.value){row=JSON.parse(raw.result.value);break;}}
  assert.ok(row,'fixture timed out');assert.equal(row.width,w);assert.equal(row.platform,platform);assert.equal(row.pass,true,JSON.stringify(row));console.log('PASS',w+'x'+h,platform,row.count+' bulbs',row.results.length+' checks');
 }
 ws.close();
}finally{chrome.kill('SIGTERM');await new Promise(r=>setTimeout(r,150));await rm(profile,{recursive:true,force:true});}
