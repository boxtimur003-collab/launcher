import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {createCipheriv,createDecipheriv,randomBytes} from 'node:crypto';
import {ProtectedVpnVault,type ProtectedCipher} from '../src/main/vpn/vault';
import {VpnLifecycleLab,type SyntheticChild} from '../src/main/vpn/controller';
import {makeWindowsVpnVault} from '../src/main/vpn/windowsVault';
import {validateRouting,validateVpnPlan,DEFAULT_ROUTING} from '../src/shared/vpnPlan';
const secret='https://vpn.example.com/token?secret=synthetic-secret';
const id='f'.repeat(32);
const profile={id,protocol:'VLESS'};
const plan={profile,routing:DEFAULT_ROUTING};
function cipherFixture(){
  let enabled=true;const key=randomBytes(32);
  const c:ProtectedCipher={
    available:async()=>enabled,
    seal:async text=>{const nonce=randomBytes(12),e=createCipheriv('aes-256-gcm',key,nonce);return Buffer.concat([nonce,e.update(text,'utf8'),e.final(),e.getAuthTag()]);},
    unseal:async bytes=>{const d=createDecipheriv('aes-256-gcm',key,bytes.subarray(0,12));d.setAuthTag(bytes.subarray(-16));return Buffer.concat([d.update(bytes.subarray(12,-16)),d.final()]).toString('utf8');}
  };
  return {c,lock:()=>{enabled=false;},unlock:()=>{enabled=true;}};
}
test('vault encrypts whole document, only fixed metadata returns, reopen/remove/routing work',async()=>{
  const directory=await fs.mkdtemp(path.join(os.tmpdir(),'vpn-vault-test-')), f=cipherFixture();
  try{
    const v=new ProtectedVpnVault(directory,f.c), entry=await v.add(secret);
    assert.deepEqual(Object.keys(entry).sort(),['id','protocol']);
    assert.equal(entry.protocol,'Подписка');
    assert.deepEqual(await v.list(),[entry]);
    const file=path.join(directory,'vpn-profiles.dpapi');
    const bytes=await fs.readFile(file);assert(!bytes.includes(Buffer.from('synthetic-secret')));assert(!bytes.includes(Buffer.from('vpn.example.com')));
    assert.deepEqual(await fs.readdir(directory),['vpn-profiles.dpapi']);
    const second=new ProtectedVpnVault(directory,f.c);assert.deepEqual(await second.list(),[entry]);
    await assert.rejects(second.add(secret),/не прошли проверку/);
    const routes={mode:'tun',defaultAction:'direct',rules:[{kind:'app',value:'Game.exe',action:'vpn'},{kind:'domain',value:'Game.example.com',action:'direct'}]};
    assert.equal((await second.setRouting(routes)).rules[0].value,'game.exe');
    const reopened=new ProtectedVpnVault(directory,f.c);assert.equal((await reopened.routing()).rules.length,2);
    await reopened.remove(entry.id);assert.deepEqual(await reopened.list(),[]);
    f.lock();await assert.rejects(reopened.add(secret),/недоступно/);await assert.rejects(reopened.list(),/недоступно/);
    await fs.writeFile(path.join(directory,'vpn-profiles.dpapi.0123456789abcdef.tmp'),bytes);
    await fs.writeFile(path.join(directory,'unrelated.tmp'),'unrelated');
    await reopened.eraseAll();assert.deepEqual(await fs.readdir(directory),['unrelated.tmp']);
  }finally{await fs.rm(directory,{recursive:true,force:true});}
});
test('vault refuses corrupt ciphertext and cannot overwrite it; invalid input is not written',async()=>{
  const directory=await fs.mkdtemp(path.join(os.tmpdir(),'vpn-vault-test-')), f=cipherFixture();
  try{
    const v=new ProtectedVpnVault(directory,f.c),file=path.join(directory,'vpn-profiles.dpapi');
    await assert.rejects(v.add('https://localhost/unsafe'),/не прошли проверку/);assert.deepEqual(await fs.readdir(directory),[]);
    f.lock();await assert.rejects(v.add(secret),/недоступно/);assert.deepEqual(await fs.readdir(directory),[]);f.unlock();
    await fs.writeFile(file,'corrupt');await assert.rejects(v.list(),/недоступно/);await assert.rejects(v.add(secret),/недоступно/);
    assert.equal(await fs.readFile(file,'utf8'),'corrupt');await v.eraseAll();
    const added=await Promise.all([v.add(secret),v.add('https://vpn.example.com/different')]);
    assert.deepEqual(await v.list(),added);
  }finally{await fs.rm(directory,{recursive:true,force:true});}
});
test('exact routing and profiles reject unknown executable paths, commands, malformed names, duplicates and extra fields',()=>{
  const base={mode:'tun',defaultAction:'direct',rules:[]};
  const rule=(kind:unknown,value:unknown,action:unknown='direct')=>({kind,value,action});
  for(const item of [rule('app','C:\\evil.exe'),rule('app','../../evil.exe'),rule('app','x.exe & command'),rule('app','*.exe'),rule('app','con.exe'),rule('domain','*.example.com'),rule('domain','https://example.com'),rule('domain','127.0.0.1'),rule('domain','x.example.com/'),rule('file','x.exe'),rule('app','x.exe','execute'),{...rule('app','x.exe'),command:'hidden'}])assert.equal(validateRouting({...base,rules:[item]}),null);
  assert.equal(validateRouting({...base,rules:[rule('app','GAME.EXE'),rule('app','game.exe')]}),null);
  assert.equal(validateRouting({...base,rules:Array.from({length:65},(_,n)=>rule('domain','x'+n+'.example.com'))}),null);
  assert.equal(validateRouting({...base,mode:'proxy',rules:[rule('app','x.exe')]}),null);
  assert.equal(validateRouting({...base,executable:'engine.exe'}),null);
  assert.equal(validateVpnPlan({...plan,command:'test'}),null);
  assert.equal(validateVpnPlan({profile:{id,protocol:'Подписка'},routing:DEFAULT_ROUTING}),null);
  assert.equal(validateVpnPlan({profile:{id,protocol:'VLESS',link:secret},routing:DEFAULT_ROUTING}),null);
  assert.deepEqual(validateVpnPlan(plan),plan);
});
function deferred(){let release!:()=>void;let fail!:()=>void;const promise=new Promise<void>((ok,no)=>{release=ok;fail=()=>no(new Error('synthetic'));});return{promise,release,fail};}
function mock(mode:'normal'|'blocked'|'kill'='normal'){
  const ready=deferred(),exit=deferred();const count={start:0,stop:0,kill:0,cleanup:0};
  const child:SyntheticChild={ready:ready.promise,exited:exit.promise,
    stop:()=>{count.stop++;if(mode==='normal')exit.release();},
    kill:()=>{count.kill++;if(mode==='kill')exit.release();},
    cleanup:()=>{count.cleanup++;}};
  return {lab:new VpnLifecycleLab({start:()=>{count.start++;return child;}},10),ready,exit,count};
}
const tick=()=>new Promise<void>(r=>setImmediate(r));
test('default disabled, consent denied or cancelled does not launch',async()=>{
  const {lab,count}=mock();assert.equal(await lab.connect(plan,async()=>true),false);assert.equal(count.start,0);
  lab.enableForTest();assert.equal(await lab.connect(plan,async()=>false),false);assert.equal(count.start,0);
  let approve!:(value:boolean)=>void;const pending=lab.connect(plan,()=>new Promise(ok=>{approve=ok;}));
  assert.equal(lab.status(),'consent');assert.equal(await lab.connect(plan,async()=>true),false);
  await lab.revoke();approve(true);assert.equal(await pending,false);assert.equal(count.start,0);assert.equal(lab.status(),'disabled');
});
test('explicit synthetic start/stop, coalesced cleanup, revoke and crash',async()=>{
  const m=mock();m.lab.enableForTest();const connecting=m.lab.connect(plan,async()=>true);await tick();m.ready.release();assert(await connecting);
  assert.equal(m.lab.status(),'active-test');assert.equal(m.count.start,1);
  const a=m.lab.stop(),b=m.lab.stop();assert.equal(a,b);assert(await a);assert.equal(m.count.cleanup,1);assert.equal(m.lab.status(),'idle');
  assert(await m.lab.revoke());assert.equal(m.lab.status(),'disabled');
  const crash=mock();crash.lab.enableForTest();const c=crash.lab.connect(plan,async()=>true);await tick();crash.ready.release();assert(await c);
  crash.exit.release();await tick();assert.equal(crash.lab.status(),'idle');assert.equal(crash.count.cleanup,1);
});
test('startup timeout, cancellation and stubborn child never report false idle',async()=>{
  const quit=mock('kill');quit.lab.enableForTest();const p=quit.lab.connect(plan,async()=>true);
  assert.equal(await p,false);assert.equal(quit.count.kill,1);assert.equal(quit.count.cleanup,1);assert.equal(quit.lab.status(),'idle');
  const stuck=mock('blocked');stuck.lab.enableForTest();const starting=stuck.lab.connect(plan,async()=>true);await tick();
  assert.equal(await stuck.lab.revoke(),false);assert.equal(await starting,false);assert.equal(stuck.lab.status(),'blocked');assert.equal(await stuck.lab.connect(plan,async()=>true),false);
  stuck.exit.release();await tick();assert(await stuck.lab.stop());assert.equal(stuck.count.cleanup,1);assert.equal(stuck.lab.status(),'disabled');
});
test('only Windows adapter can use OS protected storage; no native engine or route integration exists',async()=>{
  if(process.platform!=='win32')await assert.rejects(makeWindowsVpnVault(),/только в Windows/);
  const src=await fs.readFile('src/main/vpn/controller.ts','utf8');
  assert.doesNotMatch(src,/\b(child_process|spawn|execFile|fetch|WebSocket|netsh|powershell|shell)\s*\(/);
});
