/** Dedicated QA executable, not imported by the launcher or production Electron entry. */
import {app,BrowserWindow,session} from 'electron';
import {pathToFileURL} from 'node:url';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import {makeWindowsVpnVault} from '../src/main/vpn/windowsVault';
import {ProtectedVpnVault} from '../src/main/vpn/vault';
import {VpnLifecycleLab} from '../src/main/vpn/controller';
import {DEFAULT_ROUTING} from '../src/shared/vpnPlan';
import {registerLocalVpnIpc} from '../src/main/vpn/localIpc';
const secret='https://vpn.example.com/qa?token=synthetic-dpapi-only';
const root=process.env.TIMOR_VPN_QA_DIR??'';
const phase=process.env.TIMOR_VPN_QA_PHASE;
let stage='startup';
function validDir():boolean{
  return Boolean(root&&path.dirname(path.resolve(root)).toLowerCase()===path.resolve(os.tmpdir()).toLowerCase()&&/^timor-vpn-native-qa-[a-zA-Z0-9]+$/.test(path.basename(root)));
}
async function lifecycle():Promise<void>{
  let starts=0,stops=0,cleanups=0,exit!:()=>void;
  const exited=new Promise<void>(r=>{exit=r;});
  const lab=new VpnLifecycleLab({start:()=>{starts++;return{ready:Promise.resolve(),exited,stop(){stops++;exit();},kill(){exit();},cleanup(){cleanups++;}};}},200);
  const plan={profile:{id:'e'.repeat(32),protocol:'Trojan'},routing:DEFAULT_ROUTING};
  assert.equal(await lab.connect(plan,async()=>true),false);assert.equal(starts,0);
  lab.enableForTest();assert.equal(await lab.connect(plan,async()=>false),false);assert.equal(starts,0);
  assert(await lab.connect(plan,async()=>true));assert.equal(lab.status(),'active-test');
  assert(await lab.revoke());assert.equal(stops,1);assert.equal(cleanups,1);assert.equal(lab.status(),'disabled');
}
async function ipcFixture(erase:boolean):Promise<void>{
  let win:BrowserWindow|null=null;let confirm=true;let consentCalls=0;
  const file=path.join(__dirname,'qa.html'),otherFile=path.join(__dirname,'qa-other.html');
  stage='ipc-network-deny';session.defaultSession.webRequest.onBeforeRequest({urls:['http://*/*','https://*/*','ws://*/*','wss://*/*']},(_details,cb)=>cb({cancel:true}));
  // Inject only QA-local consent fixture. Production registration always uses the native confirmation dialog.
  stage='ipc-register';const gate=registerLocalVpnIpc(()=>win,file,async()=>{consentCalls++;return confirm;},reason=>{if(stage==='ipc-status-default-off'||stage==='ipc-reload-off')stage='ipc-guard-'+reason;});
  const options={show:false,webPreferences:{preload:path.join(__dirname,'preload.js'),contextIsolation:true,nodeIntegration:false,sandbox:true,webSecurity:true}};
  const request=(target:BrowserWindow,raw:unknown):Promise<{ok:boolean;data?:unknown}>=>target.webContents.executeJavaScript('window.vpnQa.request('+JSON.stringify(raw)+')');
  stage='ipc-window-create';win=new BrowserWindow(options);gate.trackWindow(win);
  const other=new BrowserWindow(options);
  try{
    stage='ipc-load-files';await win.loadFile(file);await other.loadFile(file);
    stage='ipc-wrong-window';assert.equal((await request(other,{op:'status'})).ok,false);
    stage='ipc-status-default-off';{const status=await request(win,{op:'status'});assert.equal(status.ok,true);const data=status.data as {available:boolean;enabled:boolean};assert.equal(data.available,true);assert.equal(data.enabled,false);assert.deepEqual(Object.keys(data).sort(),['available','enabled']);}
    assert.equal((await request(win,{op:'snapshot'})).ok,false);
    stage='ipc-consent-denied';confirm=false;assert.equal((await request(win,{op:'enable'})).ok,false);
    stage='ipc-consent-approved';confirm=true;assert.equal((await request(win,{op:'enable'})).ok,true);
    assert.equal((await request(win,{op:'connect'})).ok,false);
    stage='ipc-snapshot';const snap=await request(win,{op:'snapshot'});assert(snap.ok);
    assert(!JSON.stringify(snap).includes('synthetic-dpapi-only'));
    if(erase){
      confirm=false;assert.equal((await request(win,{op:'erase'})).ok,false);
      stage='ipc-erase';confirm=true;assert.equal((await request(win,{op:'erase'})).ok,true);
    }else{
      const sample='vless://11111111-2222-4333-8444-555555555555@vpn.example.com:443?security=tls&encryption=none&type=tcp';
      stage='ipc-invalid-profile';assert.equal((await request(win,{op:'add',link:sample+'&allowInsecure=1'})).ok,false);
      confirm=false;assert.equal((await request(win,{op:'add',link:sample})).ok,false);
      stage='ipc-add';confirm=true;const added=await request(win,{op:'add',link:sample});assert(added.ok);
      assert(!JSON.stringify(added).includes('11111111-2222'));
      const id=(added.data as {profiles:{id:string;protocol:string}[]}).profiles.find(p=>p.protocol==='VLESS')?.id;
      assert(id);confirm=false;assert.equal((await request(win,{op:'remove',id})).ok,false);
      stage='ipc-remove';confirm=true;assert.equal((await request(win,{op:'remove',id})).ok,true);
      stage='ipc-routing';assert.equal((await request(win,{op:'routing',routing:{mode:'tun',defaultAction:'direct',rules:[{kind:'app',value:'QA.EXE',action:'vpn'}]}})).ok,true);
    }
    stage='ipc-wrong-file';await win.loadFile(otherFile);
    assert.equal((await request(win,{op:'snapshot'})).ok,false);
    stage='ipc-query';await win.loadURL(pathToFileURL(file).href+'?unexpected=1');assert.equal((await request(win,{op:'status'})).ok,false);
    stage='ipc-hash';await win.loadURL(pathToFileURL(file).href+'#unexpected');assert.equal((await request(win,{op:'status'})).ok,false);
    await win.loadFile(file);
    stage='ipc-reload-off';{const status=await request(win,{op:'status'});assert.equal(status.ok,true);const data=status.data as {available:boolean;enabled:boolean};assert.equal(data.available,true);assert.equal(data.enabled,false);assert.deepEqual(Object.keys(data).sort(),['available','enabled']);}
    assert(consentCalls>=3);
  }finally{gate.revoke();other.destroy();win.destroy();win=null;}
}
async function run():Promise<void>{
  assert.equal(process.platform,'win32');assert(app.isPackaged);assert(validDir());
  assert(['write','read'].includes(phase??''));
  stage='dpapi-open';const vault=await makeWindowsVpnVault();
  const file=path.join(root,'vpn-profiles.dpapi');
  if(phase==='write'){
    assert.deepEqual(await vault.list(),[]);
    stage='dpapi-write';const entry=await vault.add(secret);
    assert.deepEqual(Object.keys(entry).sort(),['id','protocol']);
    assert.equal(entry.protocol,'Подписка');
    stage='dpapi-ciphertext';const encrypted=await fs.readFile(file);
    assert(encrypted.length>0);
    assert(!encrypted.includes(Buffer.from(secret)));
    assert(!encrypted.includes(Buffer.from('synthetic-dpapi-only')));
    assert(!encrypted.includes(Buffer.from('vpn.example.com')));
    await vault.setRouting({mode:'tun',defaultAction:'direct',rules:[{kind:'app',value:'qa.exe',action:'vpn'}]});
    stage='synthetic-lifecycle';await lifecycle();
    await ipcFixture(false);stage='dpapi-fail-closed';
    // A fail-closed cipher cannot modify ciphertext, even on a native Windows host.
    const unavailable=new ProtectedVpnVault(root,{available:async()=>false,seal:async()=>{throw Error('must not seal');},unseal:async()=>{throw Error('must not unseal');}});
    await assert.rejects(unavailable.list(),/недоступно/);
    await assert.rejects(unavailable.add('https://vpn.example.com/second'),/недоступно/);
    assert.equal((await vault.list()).length,1);
  }else{
    // Independent packaged EXE process under the same Windows identity must decrypt the stored DPAPI data.
    stage='dpapi-read-after-restart';const items=await vault.list();assert.equal(items.length,1);assert.equal(items[0].protocol,'Подписка');
    assert.deepEqual(Object.keys(items[0]).sort(),['id','protocol']);
    assert.equal((await vault.routing()).rules[0].value,'qa.exe');
    await ipcFixture(true);stage='dpapi-erase-postcheck';assert.deepEqual(await vault.list(),[]);
    await assert.rejects(fs.stat(file),{code:'ENOENT'});
  }
}
if(!validDir()||process.platform!=='win32'||!app.isPackaged){
  app.exit(2);
}else{
  app.setPath('userData',root);
  app.disableHardwareAcceleration();
  app.on('window-all-closed',()=>undefined);
  // Only hidden isolated QA windows, exact local file, all HTTP(S) denied.
  void app.whenReady().then(run).then(async()=>{
    await fs.writeFile(path.join(root,'qa-'+phase+'.result'),'PASS');
    app.exit(0);
  }).catch(async()=>{
    // Never print or serialize caught errors, which could contain secret text.
    await fs.writeFile(path.join(root,'qa-'+phase+'.result'),'FAIL:'+stage).catch(()=>undefined);
    app.exit(1);
  });
}
