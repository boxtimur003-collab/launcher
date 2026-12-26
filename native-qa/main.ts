/** Native Windows fixture main. No production launcher entry, Firebase, updater,
 * real profile, OS cursor/input, capture, or unattended capability. */
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {app,BrowserWindow,session} from 'electron';
import {HelpDeviceClient,type HelpAuthLease,type HelpAuthSnapshot,type BrokerReply} from '../src/main/helpDevice';
import {RestrictedHelpWindow} from '../src/main/helpNative';
import {currentHelpSnapshot,validHelpChildReady,type HelpScope,type HelpSnapshot} from '../src/renderer/social/helpConsent';
import {armFixtureGesture,nativeReady,promptRecords} from './fixture-electron';
const {createHelpBroker}=require('../functions/help-broker.cjs');
const HOST='synthetic-friend',OWNER='synthetic-owner';
const root=process.env.TIMOR_HELP_NATIVE_QA_TEMP,runnerTemp=process.env.RUNNER_TEMP;
const inRunner=(p:string)=>!!runnerTemp&&path.resolve(p).toLowerCase().startsWith(path.resolve(runnerTemp).toLowerCase()+path.sep);
if(process.platform!=='win32'||process.versions.electron!=='44.12.2'||!root||!path.isAbsolute(root)||!fs.existsSync(root)||!inRunner(root)||!inRunner(process.execPath)||path.basename(process.execPath).toLowerCase()!=='timorhelpqa.exe'||!path.basename(root).startsWith('timor-help-native-profile-')||app.getName()!=='timor-help-native-fixture'||process.env.TIMOR_HELP_NATIVE_QA!=='LOCAL_FIXTURE_ONLY')throw Error('Requires disposable Windows Electron 44.12.2 fixture');
const proofPath=path.join(root,'native-help-proof.json');assert.equal(fs.existsSync(proofPath),false);
for(const key of ['userData','sessionData'] as const){const dir=path.join(root,key);fs.mkdirSync(dir,{recursive:true});app.setPath(key,dir);}
const logs=path.join(root,'logs');fs.mkdirSync(logs,{recursive:true});app.setAppLogsPath(logs);
const blocked:string[]=[];function restrict(s:Electron.Session){s.webRequest.onBeforeRequest({urls:['<all_urls>']},(details,cb)=>{const allowed=details.url.startsWith('data:')||details.url==='about:blank';if(!allowed)blocked.push(details.url.split(':')[0]!);cb({cancel:!allowed});});s.setPermissionRequestHandler((_w,_permission,cb)=>cb(false));s.setPermissionCheckHandler(()=>false);}
const nativeActivity:Array<Record<string,unknown>>=[];let nativeActivityCount=0;
app.on('session-created',restrict);app.on('web-contents-created',(_e,w)=>{
 w.setWindowOpenHandler(()=>({action:'deny'}));
 // Diagnostic metadata only: no key, coordinates, button, text or input payload.
 const note=(kind:string,type:string)=>{if(w.isDestroyed()||!w.getURL().startsWith('data:text/html;charset=utf-8,'))return;const host=BrowserWindow.fromWebContents(w);if(!host||host.isDestroyed()||host.getTitle()!=='Видимая помощь Timor Launcher')return;nativeActivityCount++;nativeActivity.push({kind,type,visible:host.isVisible(),focused:host.isFocused()});if(nativeActivity.length>40)nativeActivity.shift();};
 w.on('before-mouse-event',(_event,input)=>note('mouse',input.type));w.on('before-input-event',(_event,input)=>note('keyboard',input.type));
});
const results:Array<Record<string,unknown>>=[];
const transportDiagnostics:Array<Record<string,unknown>>=[];
const delay=(ms:number)=>new Promise<void>(r=>setTimeout(r,ms));
function deferred(){let resolve!:()=>void;const promise=new Promise<void>(r=>{resolve=r;});return {promise,resolve};}
async function until(label:string,condition:()=>boolean|Promise<boolean>,ms=5000){const end=Date.now()+ms;while(Date.now()<end){if(await condition())return;await delay(60);}throw Error(label);}
const snapshot=(r:BrokerReply):HelpSnapshot=>{assert.ok(r.scope&&r.phase&&typeof r.expiresAt==='number');return r as HelpSnapshot;};
function memoryStore(){type Row=Record<string,unknown>;type Ref={path:string};const rows=new Map<string,Row>([[`friendships/${[HOST,OWNER].sort().join('_')}`,{status:'accepted',users:[HOST,OWNER].sort()}]]);let queue:Promise<unknown>=Promise.resolve();return{rows,store:{doc:(p:string)=>({path:p}),runTransaction<T>(fn:(tx:unknown)=>Promise<T>):Promise<T>{const job=queue.then(async()=>{const copy=new Map([...rows].map(([k,v])=>[k,structuredClone(v)]));let wrote=false;const tx={get:async(r:Ref)=>{assert.equal(wrote,false);return{exists:copy.has(r.path),data:()=>copy.get(r.path)};},create:(r:Ref,v:Row)=>{wrote=true;assert.equal(copy.has(r.path),false);copy.set(r.path,structuredClone(v));},set:(r:Ref,v:Row,o?:{merge?:boolean})=>{wrote=true;copy.set(r.path,structuredClone(o?.merge?{...copy.get(r.path),...v}:v));},update:(r:Ref,v:Row)=>{wrote=true;assert.ok(copy.has(r.path));copy.set(r.path,structuredClone({...copy.get(r.path),...v}));},delete:(r:Ref)=>{wrote=true;copy.delete(r.path);}};const out=await fn(tx);rows.clear();for(const [k,v] of copy)rows.set(k,v);return out;});queue=job.catch(()=>undefined);return job;}}};}
function lease(uid:string){let current:HelpAuthSnapshot|null={uid,ownerUid:OWNER,epoch:'fixture-'+randomBytes(8).toString('hex')};const listeners=new Set<()=>void>();const auth:HelpAuthLease={current:()=>current,onChange(cb){listeners.add(cb);return()=>listeners.delete(cb);}};return{auth,revoke(){current=null;for(const cb of [...listeners])cb();}};}
async function pair(){const {rows,store}=memoryStore(),registeredAt=Math.floor(Date.now()/1000)-10,hostLease=lease(HOST),helperLease=lease(OWNER);let hold:{entered:ReturnType<typeof deferred>;release:ReturnType<typeof deferred>}|null=null;let calls=0;
 const auth={verifyIdToken:async(token:string)=>{assert.ok(token===HOST||token===OWNER);return{uid:token,auth_time:registeredAt,exp:registeredAt+3600,email_verified:true};}};const broker=createHelpBroker({auth,firestore:store,serverTimestamp:()=>Date.now(),pinnedOwnerUid:OWNER,enabled:true,clock:()=>Date.now()});
 const rpc=(uid:string)=>async(data:object)=>{calls++;const r=await broker({auth:{uid},rawRequest:{headers:{authorization:'Bearer '+uid}},data});const op=(data as {op?:string}).op;if(op&&['action','heartbeat','pause','resume','stop','consent'].includes(op)){transportDiagnostics.push({role:uid===HOST?'host':'helper',op,phase:r.phase??null,hint:!!r.action,remainingMs:r.action?r.action.expiresAt-Date.now():null});if(transportDiagnostics.length>100)transportDiagnostics.shift();}if(uid===HOST&&hold&&(data as {op?:string}).op==='heartbeat'&&r.action){const pending=hold;hold=null;pending.entered.resolve();await pending.release.promise;}return r;};
 const host=await HelpDeviceClient.connect(hostLease.auth,rpc(HOST)),helper=await HelpDeviceClient.connect(helperLease.auth,rpc(OWNER));
 await helper.command('current',{});const pending=snapshot(await host.command('request',{ownerUid:OWNER}));const scope=pending.scope;await helper.scoped('accept',scope);const accepted=snapshot(await host.command('current',{}));assert.equal(accepted.phase,'helper-accepted');
 let timer:ReturnType<typeof setInterval>|null=null,busy=false;const pump=()=>{timer=setInterval(()=>{if(busy)return;busy=true;void helper.scoped('heartbeat',scope).catch(()=>undefined).finally(()=>{busy=false;});},750);};
 const stopPump=()=>{if(timer)clearInterval(timer);timer=null;};
 return{rows,host,helper,hostLease,scope,accepted,pump,stopPump,holdNextAction(){const h={entered:deferred(),release:deferred()};hold=h;return h;},calls:()=>calls,close(){stopPump();hold?.release.resolve();host.close();helper.close();}};
}
let parent:BrowserWindow|null=null;const staticParent='data:text/html;charset=utf-8,'+encodeURIComponent('<!doctype html><meta charset="utf-8"><title>Timor native help QA fixture</title><h1>Isolated native help QA</h1><p>Explicit main-owned fixture gesture only; not a human click or OS management.</p>');
async function focusParent(){assert.ok(parent&&!parent.isDestroyed());parent.show();parent.focus();await until('NATIVE_FOCUS_UNAVAILABLE: parent',()=>nativeReady(parent!),3500);}
function childFor(){const windows=BrowserWindow.getAllWindows().filter(w=>w!==parent&&w.getParentWindow()===parent&&w.getTitle()==='Видимая помощь Timor Launcher');assert.equal(windows.length,1);return windows[0]!;}
async function openActive(p:Awaited<ReturnType<typeof pair>>){assert.ok(parent);await focusParent();armFixtureGesture(parent,1,'initial');const offered:RestrictedHelpWindow[]=[];const win=await RestrictedHelpWindow.open(parent,p.host,p.accepted,{isCurrent:()=>true,onCreated:w=>{offered.push(w);}});assert.ok(win,'NATIVE_HELP_OPEN_FAILED: actual focused child and fixture consent not established');assert.equal(offered.length,1);assert.ok(win===offered[0]);const child=childFor();assert.ok(nativeReady(child),'actual child window must be visible and focused');const state=win.currentSnapshot();assert.ok(state&&currentHelpSnapshot(p.host.identity(),state,Date.now()));assert.ok(validHelpChildReady(p.host.identity(),state,win.readyAttestation(),Date.now()));assert.equal(await child.webContents.executeJavaScript("document.getElementById('state').textContent",false),'Активная помощь');p.pump();return{win,child};}
async function ended(p:Awaited<ReturnType<typeof pair>>){await until('broker terminal stop',()=>p.rows.get('helpBrokerSessions/'+p.scope.request)?.phase==='ended');}
async function run(){
 await app.whenReady();restrict(session.defaultSession);
 parent=new BrowserWindow({width:540,height:320,title:'Timor native help QA fixture',show:false,webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false,webSecurity:true,devTools:false}});await parent.loadURL(staticParent);await focusParent();
 results.push({scenario:'real native parent focus',visible:parent.isVisible(),focused:parent.isFocused(),fixtureProfile:path.resolve(app.getPath('userData')).toLowerCase()===path.resolve(root!,'userData').toLowerCase()});
 // Native eligibility: a hidden parent cannot create a child/prompt.
 let p=await pair();try{const prompts=promptRecords().length;parent.hide();let created=false;const no=await RestrictedHelpWindow.open(parent,p.host,p.accepted,{isCurrent:()=>true,onCreated:()=>{created=true;}});assert.equal(no,null);assert.equal(created,false);assert.equal(promptRecords().length,prompts);await p.host.scoped('stop',p.scope);results.push({scenario:'hidden parent denied',pass:true});}finally{p.close();await focusParent();}
 // Explicit fixture cancellation creates no visible child and denies consent.
 p=await pair();try{armFixtureGesture(parent,0,'initial');const no=await RestrictedHelpWindow.open(parent,p.host,p.accepted,{isCurrent:()=>true,onCreated:()=>undefined});assert.equal(no,null);assert.equal(BrowserWindow.getAllWindows().filter(w=>w.getParentWindow()===parent).length,0);await ended(p);results.push({scenario:'fixture cancel',pass:true});}finally{p.close();}
 // Real dedicated native window, exact action, pause/resume and held reply
 // after synchronous local stop. No mouse/key/system input is injected.
 p=await pair();try{const {win,child}=await openActive(p);results.push({scenario:'native visible focused child + fixture grant',pass:true,attested:!!win.readyAttestation()});// An incidental real desktop input may pause the visible window. Verify
  // pause and permit ONE separate fixture gesture, never bypass or auto-focus.
  let recovered=false;
  async function recoverRealPause(){
   assert.equal(recovered,false,'NATIVE_ACTIVITY_UNSUITABLE: repeated local input');
   assert.ok(nativeReady(child),'NATIVE_ACTIVITY_UNSUITABLE: focus not retained');
   assert.equal(win.currentSnapshot()?.phase,'paused');assert.ok(nativeActivity.length>0,'Expected diagnostic native input event');
   await until('actual pause banner',async()=>await child.webContents.executeJavaScript("document.getElementById('state').textContent",false)==='Помощь на паузе');
   await until('actual local input broker pause',()=>p.rows.get('helpBrokerSessions/'+p.scope.request)?.phase==='paused');
   assert.equal(await child.webContents.executeJavaScript("document.getElementById('java').classList.contains('marked')",false),false);
   results.push({scenario:'actual native input pauses visible help and clears hint',pass:true});
   const count=nativeActivityCount;await delay(400);assert.equal(nativeActivityCount,count,'NATIVE_ACTIVITY_UNSUITABLE: continuing native input');
   assert.ok(nativeReady(child));recovered=true;armFixtureGesture(child,1,'resume');const resumed=await win.resumeVisible();assert.ok(resumed&&resumed.phase==='active','NATIVE_ACTIVITY_UNSUITABLE: explicit fixture resume failed');assert.ok(win.readyAttestation());results.push({scenario:'one separate explicit fixture resume after actual pause',pass:true});
  }
  await delay(350);if(win.currentSnapshot()?.phase==='paused')await recoverRealPause();
  async function hintOnce(){await p.helper.command('action',{request:p.scope.request,generation:p.scope.generation,tile:'java',operation:'highlight'});await until('semantic marker not shown',async()=>win.currentSnapshot()?.phase==='paused'||await child.webContents.executeJavaScript("document.getElementById('java').classList.contains('marked')",false));}
  await hintOnce();if(win.currentSnapshot()?.phase==='paused'){await recoverRealPause();await delay(270);await hintOnce();}
  assert.equal(win.currentSnapshot()?.phase,'active','NATIVE_ACTIVITY_UNSUITABLE: local pause after fixture recovery');assert.equal(await child.webContents.executeJavaScript("document.getElementById('java').classList.contains('marked')",false),true);assert.ok(nativeReady(child));results.push({scenario:'real isolated DOM semantic hint',pass:true});
  // A separately signed hint obtained by the real broker is deliberately held
  // past its original TTL; release must not apply it, even while focus/lease persist.
  await delay(270);const stale=p.holdNextAction();await p.helper.command('action',{request:p.scope.request,generation:p.scope.generation,tile:'minecraft',operation:'choose'});await until('stale fixture reply reached',()=>Promise.race([stale.entered.promise.then(()=>true),delay(60).then(()=>false)]));await delay(1100);stale.release.resolve();await delay(350);assert.ok(nativeReady(child));assert.equal(await child.webContents.executeJavaScript("document.getElementById('minecraft').classList.contains('chosen')",false),false);assert.equal(await child.webContents.executeJavaScript("document.getElementById('java').classList.contains('marked')",false),true);results.push({scenario:'expired held hint rejected without extending TTL',pass:true});
  win.pauseOnLocalInput();await until('pause banner',async()=>await child.webContents.executeJavaScript("document.getElementById('state').textContent",false)==='Помощь на паузе');await until('broker pause',()=>p.rows.get('helpBrokerSessions/'+p.scope.request)?.phase==='paused');assert.ok(nativeReady(child));armFixtureGesture(child,1,'resume');const resumed=await win.resumeVisible();assert.ok(resumed&&resumed.phase==='active');assert.ok(win.readyAttestation());results.push({scenario:'local fixture pause/resume',pass:true});
  await delay(270);const held=p.holdNextAction();await p.helper.command('action',{request:p.scope.request,generation:p.scope.generation,tile:'connection',operation:'choose'});await until('held reply reached',()=>Promise.race([held.entered.promise.then(()=>true),delay(60).then(()=>false)]));win.stop('fixture local stop');assert.ok(child.isDestroyed());assert.equal(win.readyAttestation(),null);assert.equal(win.currentSnapshot(),null);held.release.resolve();await ended(p);await delay(200);assert.ok(child.isDestroyed());assert.equal(win.currentSnapshot(),null);results.push({scenario:'local STOP rejects held response',pass:true});
 }finally{p.close();await focusParent();}
 // Real child blur/focus loss caused by focusing another test-owned window.
 p=await pair();try{const {win,child}=await openActive(p);const neutral=new BrowserWindow({width:400,height:220,show:false,title:'QA neutral owned window',webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false}});await neutral.loadURL('data:text/html,<p>QA neutral window</p>');neutral.show();neutral.focus();await until('NATIVE_FOCUS_UNAVAILABLE: neutral test window',()=>nativeReady(neutral),3500);await until('real blur did not end dedicated child',()=>child.isDestroyed());assert.equal(win.readyAttestation(),null);await ended(p);neutral.destroy();results.push({scenario:'real native focus loss stops help',pass:true});}finally{p.close();await focusParent();}
 // Actual 5s peer heartbeat lapse; no synthetic clock advancement.
 p=await pair();try{const {win,child}=await openActive(p);p.stopPump();await until('heartbeat expiry did not destroy child',()=>child.isDestroyed(),8000);assert.equal(win.readyAttestation(),null);results.push({scenario:'actual heartbeat expiry',pass:true});}finally{p.close();await focusParent();}
 // Main-owned fixture auth invalidation synchronously ends native child.
 p=await pair();try{const {win,child}=await openActive(p);p.hostLease.revoke();assert.ok(child.isDestroyed());assert.equal(win.readyAttestation(),null);results.push({scenario:'local auth invalidation stops child',pass:true});}finally{p.close();}
 assert.deepEqual(blocked,[]);results.push({scenario:'all fixture windows local only, no network',pass:true});
 fs.writeFileSync(proofPath,JSON.stringify({status:'PASS',electron:process.versions.electron,platform:process.platform,packagedLike:app.isPackaged,appPathIsFixture:path.basename(app.getAppPath())==='app',realNativeFocus:true,fixtureGestureOnly:true,nativeActivity,prompts:promptRecords(),results},null,2),{flag:'wx'});
}
void run().then(()=>{for(const w of BrowserWindow.getAllWindows())if(!w.isDestroyed())w.destroy();app.exit(0);},error=>{try{fs.writeFileSync(proofPath,JSON.stringify({status:'FAIL',electron:process.versions.electron,platform:process.platform,error:error instanceof Error?error.message:String(error),results,transportDiagnostics,nativeActivity,prompts:promptRecords()},null,2),{flag:'wx'});}catch{}for(const w of BrowserWindow.getAllWindows())if(!w.isDestroyed())w.destroy();app.exit(1);});
