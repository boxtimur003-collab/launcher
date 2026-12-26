import {app,BrowserWindow,session} from 'electron';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {registerLocalVpnIpc} from '../src/main/vpn/localIpc';
import {VpnPreviewEpoch} from '../src/shared/vpnPreviewEpoch';
import type {GuardFailure} from '../src/main/vpn/localGuard';

// Stand-alone packaged fixture; stock browser preload and locked main VPN IPC, never stock app startup.
const stage=process.env.TIMOR_VPN_QA_STAGE,report=process.env.TIMOR_VPN_QA_REPORT;
assert.equal(process.env.TIMOR_VPN_NATIVE_QA,'1');assert.equal(process.platform,'win32');assert.equal(process.arch,'x64');assert(app.isPackaged);assert(stage&&report&&path.isAbsolute(stage)&&path.dirname(report)===stage);
app.setPath('userData',path.join(stage,'private-profile'));app.disableHardwareAcceleration();
const expected=path.join(__dirname,'../renderer/index.html'),foreign=path.join(__dirname,'../renderer/foreign.html'),preload=path.join(__dirname,'../preload/index.js');
const allowed=new Set([pathToFileURL(expected).href,pathToFileURL(foreign).href,'about:blank']);const checks:string[]=[];const failures:GuardFailure[]=[];let deniedRequests=0;let current:BrowserWindow|null=null;const windows:BrowserWindow[]=[];
app.on('window-all-closed',()=>{});
function note(s:string){checks.push(s);console.log('PASS '+s);}
const evalApi=async(win:BrowserWindow,source:string)=>win.webContents.executeJavaScript(source,false);
async function create(file:string,tracked:boolean,guard:ReturnType<typeof registerLocalVpnIpc>):Promise<BrowserWindow>{
 const win=new BrowserWindow({show:false,width:500,height:400,webPreferences:{preload,sandbox:true,contextIsolation:true,nodeIntegration:false,webSecurity:true,session:session.fromPartition('vpn-native-fixture')}});windows.push(win);
 win.webContents.setWindowOpenHandler(()=>({action:'deny'}));win.webContents.on('will-navigate',(e,url)=>{if(!allowed.has(url))e.preventDefault();});
 if(tracked){current=win;guard.trackWindow(win);}await win.loadFile(file);return win;
}
const denyExpressions=["v.enable()","v.snapshot()","v.add('vless://11111111-2222-4333-8444-555555555555@vpn.example.com:443?security=tls&encryption=none')","v.remove('a'.repeat(32))","v.check('a'.repeat(32))","v.connect('a'.repeat(32))","v.disconnect()","v.proxyAccess()","v.erase()","v.routing({mode:'proxy',defaultAction:'direct',rules:[]})"];
async function denied(win:BrowserWindow){const result=await evalApi(win,`(async()=>{const v=window.timor.vpn;const result=[];for(const run of [${denyExpressions.map(x=>'()=>'+x).join(',')}]){try{await run();result.push(false)}catch(e){result.push(e?.message==='VPN закрыт до проверки привязки аккаунта.')}}return result})()`);assert.deepEqual(result,Array(denyExpressions.length).fill(true));}
async function lockedStatus(win:BrowserWindow){assert.deepEqual(await evalApi(win,'window.timor.vpn.status()'),{available:false,enabled:false});assert.deepEqual(await evalApi(win,'window.timor.vpn.connection()'),{available:false,state:'unavailable'});assert.equal(await evalApi(win,'window.timor.vpn.acknowledgeAccountAccess()'),false);}
async function run(){
 const isolated=session.fromPartition('vpn-native-fixture');isolated.webRequest.onBeforeRequest((d,cb)=>{const permitted=allowed.has(d.url);if(!permitted)deniedRequests++;cb({cancel:!permitted});});
 isolated.setPermissionRequestHandler((_w,_p,cb)=>cb(false));isolated.setPermissionCheckHandler(()=>false);
 const guard=registerLocalVpnIpc(()=>current,expected,f=>failures.push(f));
 const a=await create(expected,true,guard);assert.equal(await evalApi(a,'window.timor.vpn.resetAccountAccess()'),true);await lockedStatus(a);await denied(a);note('stock packaged preload requests reach locked IPC; ten state/profile/connect mutations rejected');
 const oldUser={},newUser={},epoch=new VpnPreviewEpoch<object>();const begin=epoch.begin(oldUser,oldUser,()=>true);assert.notEqual(begin,null);assert(epoch.complete(oldUser,oldUser,begin!));
 // The actual stock synchronous reset is the host proof. Synthetic lifecycle identities only.
 const reset=await evalApi(a,'window.timor.vpn.resetAccountAccess()');assert(epoch.reset(()=>reset===true));assert(!epoch.visible());assert(!epoch.complete(oldUser,newUser,begin!));await lockedStatus(a);await denied(a);note('logout reset synchronous, stale Gate result cannot reopen, all provider/profile operations still denied');
 const foreignWin=await create(expected,false,guard);
 const senderStart=failures.length;assert.equal(await evalApi(foreignWin,'window.timor.vpn.resetAccountAccess()'),false);assert.equal(await evalApi(foreignWin,'window.timor.vpn.status().then(()=>false,()=>true)'),true);assert.deepEqual(failures.slice(senderStart),['sender','sender']);
 // Deliberately change the active-window callback without tracking it. Distinguish
 // exact sender mismatch (above) from a disconnected active/owned window identity.
 current=foreignWin;const windowStart=failures.length;assert.equal(await evalApi(foreignWin,'window.timor.vpn.resetAccountAccess()'),false);assert.equal(await evalApi(foreignWin,'window.timor.vpn.status().then(()=>false,()=>true)'),true);assert.deepEqual(failures.slice(windowStart),['window','window']);current=a;
 note('untracked sender and active/owned window mismatch independently rejected');
 await a.loadFile(foreign);assert.equal(await evalApi(a,'window.timor.vpn.resetAccountAccess()'),false);assert.equal(await evalApi(a,'window.timor.vpn.status().then(()=>false,()=>true)'),true);assert(failures.includes('url'));note('tracked window with wrong file URL rejected');
 await a.loadFile(expected);assert.equal(await evalApi(a,'window.timor.vpn.resetAccountAccess()'),true);await lockedStatus(a);await denied(a);note('navigation back cannot restore native entitlement');
 const b=await create(expected,true,guard);assert.equal(await evalApi(a,'window.timor.vpn.resetAccountAccess()'),false);assert.equal(await evalApi(a,'window.timor.vpn.status().then(()=>false,()=>true)'),true);assert.equal(await evalApi(b,'window.timor.vpn.resetAccountAccess()'),true);await lockedStatus(b);await denied(b);note('replacement tracked window revokes previous window and remains hard locked');
 const failedEpoch=new VpnPreviewEpoch<object>();const next=failedEpoch.begin(newUser,newUser,()=>true);assert(next!==null&&failedEpoch.complete(newUser,newUser,next));assert(!failedEpoch.reset(()=>false));assert(!failedEpoch.complete(newUser,newUser,next));assert.equal(failedEpoch.begin(newUser,newUser,()=>true),null);note('reset failure latches optional renderer readiness closed');
 guard.revoke();for(const win of windows)if(!win.isDestroyed())win.destroy();assert(windows.every(w=>w.isDestroyed()));note('owned fixture windows closed; no provider ever constructed');
 assert.equal(deniedRequests,0);await fs.writeFile(report!,JSON.stringify({checks,guardCategories:[...new Set(failures)],deniedRequests,providerCreated:false,realAccount:false}),{flag:'wx'});app.exit(0);
}
const timer=setTimeout(()=>app.exit(9),45_000);void app.whenReady().then(run).catch(e=>{console.error('QA failure',e instanceof Error?e.message.slice(0,200):'unknown');for(const w of windows)if(!w.isDestroyed())w.destroy();app.exit(1);}).finally(()=>clearTimeout(timer));
