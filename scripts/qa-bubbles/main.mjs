import {app,BrowserWindow,session} from 'electron';
import assert from 'node:assert/strict';
import path from 'node:path';
import fs from 'node:fs/promises';
import {mkdirSync,writeFileSync} from 'node:fs';
const wait=ms=>new Promise(r=>setTimeout(r,ms));
async function run(){
const output=process.env.TIMOR_BUBBLE_QA_REPORT;
assert.equal(process.platform,'win32');
assert.ok(output);
const report={ok:false,checks:[],metrics:{},stage:'start'};
let w;
const checkpoint=stage=>{report.stage=stage;writeFileSync(output,JSON.stringify(report,null,2));console.log('QA',stage);};
const watchdog=setTimeout(()=>{report.error='native QA watchdog at '+report.stage;checkpoint(report.stage);app.exit(1);},45000);
try{
 checkpoint('main started');
 assert.equal(app.isPackaged,true);
 const profile=path.join(process.env.TEMP,'bubble-private-profile');
 mkdirSync(profile,{recursive:true});
 app.setPath('userData',profile);
 for(const sw of ['disable-background-networking','disable-component-update','no-first-run','disable-sync'])app.commandLine.appendSwitch(sw);
 app.on('window-all-closed',()=>{});
 checkpoint('waiting for app ready');
 await app.whenReady();
 checkpoint('app ready');
 // Synthetic test only: no Firebase, no calls, no account, no requests to external endpoints.
 session.defaultSession.webRequest.onBeforeRequest((d,cb)=>cb({cancel:!d.url.startsWith('file://')}));
 w=new BrowserWindow({width:1180,height:760,minWidth:980,minHeight:640,frame:false,show:false,webPreferences:{contextIsolation:true,nodeIntegration:false,sandbox:true,webSecurity:true,backgroundThrottling:false}});
 checkpoint('native window created');
 await w.loadFile(path.join(app.getAppPath(),'fixture.html'));
 checkpoint('renderer loaded');
 w.show();w.focus();w.webContents.focus();
 const js=s=>w.webContents.executeJavaScript(s);
 const snapshot=()=>js('window.qa.snapshot()');
 let initial;
 for(let i=0;i<10;i++){await wait(100);initial=await snapshot();if(initial.focus&&initial.active==='on'&&initial.canvasPresent)break;}
 report.metrics.startup=initial;checkpoint('native startup snapshot');
 if(initial.reducedMotion){
   // CI's OS accessibility preference may disable production decoration. Prove
   // it is honored first, then emulate only this test WebContents (never OS/user settings).
   assert.equal(initial.centers.length,0,'native reduced-motion preference honored');
   w.webContents.debugger.attach('1.3');
   await w.webContents.debugger.sendCommand('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'no-preference'}]});
   await wait(120);
   assert.equal((await snapshot()).reducedMotion,false,'fixture media emulation only');
   report.metrics.reducedMotionEmulated=true;
 }
 for(let i=0;i<30;i++){await wait(100);initial=await snapshot();if(initial.focus&&initial.active==='on'&&initial.centers.length)break;}
 report.metrics.afterStartup=initial;checkpoint('native first-paint snapshot');
 assert.equal(initial.active,'on','native active/focus flag must enable drawing');
 assert.equal(initial.focus,true,'native window must be focused');
 assert.ok(initial.centers.length>0);
 assert.equal(initial.scopedCanvasCount,1);assert.equal(initial.allCanvasCount,1);
 assert.equal(initial.canvasParent,'chat-wrap');assert.equal(initial.wall,'bubbles');assert.equal(initial.staticBubbleTheme,true);
 assert.ok(initial.canvasRect.x>0&&initial.canvasRect.y>0&&initial.canvasRect.width<1180&&initial.backingPixels<=900001);
 report.checks.push('exact scoped ChatScroll, static bubble theme, bounded single canvas');
 checkpoint('window focused and pixels painted');
 const move=(x,y)=>w.webContents.sendInputEvent({type:'mouseMove',x:Math.round(x),y:Math.round(y),movementX:0,movementY:0});
 const metrics=[];
 for(const fast of [false,true]){
   move(10,90);
   await js(`window.qa.resetSeed();window.qa.render(${fast})`);
   await wait(240);
   const before=await snapshot();
   assert.ok(before.active==='on'&&before.centers.length);
   const candidates=before.centers.map((p,index)=>({p,index,nearest:Math.min(...before.centers.filter((_,i)=>i!==index).map(q=>Math.hypot(p.x-q.x,p.y-q.y)))}))
    .filter(({p})=>p.x>220&&p.x<950&&p.y>150&&p.y<580).sort((a,b)=>b.nearest-a.nearest);
   const target=candidates[0];assert.ok(target&&target.nearest>60,'choose an isolated visible sprite');
   move(target.p.x-155,target.p.y);
   await wait(30);
   const start=await snapshot();
   const origin=start.centers[target.index];
   assert.ok(origin);
   move(origin.x-85,origin.y);
   const sent=Date.now();
   let data,firstAt;
   for(let i=0;i<8;i++){
     await wait(25);data=await snapshot();
     const dx=data.centers[target.index]?.x-origin.x;
     if(firstAt===undefined&&dx>=3)firstAt=Date.now()-sent;
   }
   const dx=data.centers[target.index]?.x-origin.x;
   assert.ok(data.moves>start.moves,'actual native sendInputEvent reached Window listener');
   assert.ok(Number.isFinite(dx)&&dx>(fast?16:9),`horizontal escape dx=${dx} fast=${fast}`);
   assert.ok(firstAt!==undefined&&firstAt<=200,`native trajectory visible within 200ms; observed ${firstAt}`);
   metrics.push({fast,dx,firstAt,paintCount:data.frames-start.frames});
   report.metrics.response=metrics;checkpoint('measured '+(fast?'fast':'balanced'));
 }
 report.metrics.response=metrics;
 assert.ok(metrics[1].dx>metrics[0].dx*1.15,'fast mode must visibly increase response in the native window');
 report.checks.push('native pointer trajectory and both balanced/fast modes');
 // Input still reaches a real underlying control: canvas overlay does not consume events.
 const p=await js('(()=>{const r=document.getElementById("qa-button").getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()');
 const click=(x,y)=>{const a={x:Math.round(x),y:Math.round(y),button:'left',clickCount:1};w.webContents.sendInputEvent({type:'mouseDown',...a});w.webContents.sendInputEvent({type:'mouseUp',...a});};
 const clicks=(await snapshot()).clicks;click(p.x,p.y);await wait(100);assert.equal((await snapshot()).clicks,clicks+1);
 report.checks.push('real underlying control click not blocked');
 // Click straight onto a painted bubble; no preparatory hover to trigger escape.
 const beforePop=await snapshot();
 const bubble=beforePop.centers.find(p=>p.x>100&&p.x<1050&&p.y>150&&p.y<620);assert.ok(bubble);
 click(bubble.x,bubble.y);await wait(120);
 assert.ok((await snapshot()).popPaints>beforePop.popPaints,'painted burst from native click');
 report.checks.push('native click-to-pop');
 await js('window.qa.render(false,true)');await wait(250);
 const both=await snapshot();assert.equal(both.scopedCanvasCount,1);assert.equal(both.allCanvasCount,1);assert.ok(both.centers.length>0);assert.equal(both.wall,'bubbles');
 report.metrics.combined={canvasRect:both.canvasRect,backingPixels:both.backingPixels,draws:both.centers.length};
 report.checks.push('combined native winter live wallpaper and chosen chat bubbles draw one canvas');
 w.hide();await wait(400);const stopped=await snapshot();await wait(240);const still=await snapshot();assert.equal(stopped.active,'off');assert.equal(still.frames,stopped.frames,'background animation paused');
 report.checks.push('native hidden window has no decorative frame loop');
 report.ok=true;
}catch(e){report.error=String(e?.stack??e);console.error(report.error);}
finally{
 clearTimeout(watchdog);
 await fs.writeFile(output,JSON.stringify(report,null,2));
 if(w&&!w.isDestroyed())w.destroy();
 app.exit(report.ok?0:1);
}

}
void run().catch(error=>{console.error(error);app.exit(1);});
