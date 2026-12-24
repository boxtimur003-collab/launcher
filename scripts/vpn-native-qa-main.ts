/** Dedicated QA executable, not imported by the launcher or production Electron entry. */
import {app} from 'electron';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import {makeWindowsVpnVault} from '../src/main/vpn/windowsVault';
import {ProtectedVpnVault} from '../src/main/vpn/vault';
import {VpnLifecycleLab} from '../src/main/vpn/controller';
import {DEFAULT_ROUTING} from '../src/shared/vpnPlan';
const secret='https://vpn.example.com/qa?token=synthetic-dpapi-only';
const root=process.env.TIMOR_VPN_QA_DIR??'';
const phase=process.env.TIMOR_VPN_QA_PHASE;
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
async function run():Promise<void>{
  assert.equal(process.platform,'win32');assert(app.isPackaged);assert(validDir());
  assert(['write','read'].includes(phase??''));
  const vault=await makeWindowsVpnVault();
  const file=path.join(root,'vpn-profiles.dpapi');
  if(phase==='write'){
    assert.deepEqual(await vault.list(),[]);
    const entry=await vault.add(secret);
    assert.deepEqual(Object.keys(entry).sort(),['id','protocol']);
    assert.equal(entry.protocol,'Подписка');
    const encrypted=await fs.readFile(file);
    assert(encrypted.length>0);
    assert(!encrypted.includes(Buffer.from(secret)));
    assert(!encrypted.includes(Buffer.from('synthetic-dpapi-only')));
    assert(!encrypted.includes(Buffer.from('vpn.example.com')));
    await vault.setRouting({mode:'tun',defaultAction:'direct',rules:[{kind:'app',value:'qa.exe',action:'vpn'}]});
    await lifecycle();
    // A fail-closed cipher cannot modify ciphertext, even on a native Windows host.
    const unavailable=new ProtectedVpnVault(root,{available:async()=>false,seal:async()=>{throw Error('must not seal');},unseal:async()=>{throw Error('must not unseal');}});
    await assert.rejects(unavailable.list(),/недоступно/);
    await assert.rejects(unavailable.add('https://vpn.example.com/second'),/недоступно/);
    assert.equal((await vault.list()).length,1);
  }else{
    // Independent packaged EXE process under the same Windows identity must decrypt the stored DPAPI data.
    const items=await vault.list();assert.equal(items.length,1);assert.equal(items[0].protocol,'Подписка');
    assert.deepEqual(Object.keys(items[0]).sort(),['id','protocol']);
    assert.equal((await vault.routing()).rules[0].value,'qa.exe');
    await vault.remove(items[0].id);assert.deepEqual(await vault.list(),[]);
    await vault.eraseAll();await assert.rejects(fs.stat(file),{code:'ENOENT'});
  }
}
if(!validDir()||process.platform!=='win32'||!app.isPackaged){
  app.exit(2);
}else{
  app.setPath('userData',root);
  app.disableHardwareAcceleration();
  // No BrowserWindow, preload, login, telemetry or network operations.
  void app.whenReady().then(run).then(async()=>{
    await fs.writeFile(path.join(root,'qa-'+phase+'.result'),'PASS');
    app.exit(0);
  }).catch(async()=>{
    // Never print or serialize caught errors, which could contain secret text.
    await fs.writeFile(path.join(root,'qa-'+phase+'.result'),'FAIL').catch(()=>undefined);
    app.exit(1);
  });
}
