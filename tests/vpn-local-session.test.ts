import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {createCipheriv,createDecipheriv,randomBytes} from 'node:crypto';
import {LocalVpnSession} from '../src/main/vpn/localSession';
import {ProtectedVpnVault,type ProtectedCipher} from '../src/main/vpn/vault';
import {decodeVpnRequest} from '../src/shared/vpnLocalApi';
const link='https://vpn.example.com/token?secret=synthetic-local-ipc';
const one='vless://11111111-2222-4333-8444-555555555555@vpn.example.com:443?security=tls&encryption=none&type=tcp';
const fixture=async()=>{
  const directory=await fs.mkdtemp(path.join(os.tmpdir(),'vpn-local-session-')),key=randomBytes(32);
  const c:ProtectedCipher={
    available:async()=>true,
    seal:async text=>{const nonce=randomBytes(12),e=createCipheriv('aes-256-gcm',key,nonce);return Buffer.concat([nonce,e.update(text,'utf8'),e.final(),e.getAuthTag()]);},
    unseal:async bytes=>{const d=createDecipheriv('aes-256-gcm',key,bytes.subarray(0,12));d.setAuthTag(bytes.subarray(-16));return Buffer.concat([d.update(bytes.subarray(12,-16)),d.final()]).toString('utf8');},
  };
  return {directory,vault:new ProtectedVpnVault(directory,c),cleanup:()=>fs.rm(directory,{recursive:true,force:true})};
};
test('strict request schema rejects arbitrary paths/commands, unknown keys and oversized/raw export',()=>{
  for(const raw of [null,[],{op:'connect'},{op:'export'},{op:'snapshot',file:'/etc/passwd'},{op:'add',link:'x'.repeat(8193)},{op:'remove',id:'path.exe'},{op:'routing',routing:{mode:'proxy',defaultAction:'direct',rules:[{kind:'app',value:'game.exe',action:'vpn'}]}}])assert.equal(decodeVpnRequest(raw),null);
  assert.deepEqual(decodeVpnRequest({op:'status'}),{op:'status'});
});
test('explicit consent and trusted caller; add/remove/erase metadata only; persisted normalized rules',async()=>{
  const f=await fixture();let allowed=false,confirmations=0,opens=0,trusted=true;
  const session=new LocalVpnSession(async()=>{opens++;return f.vault;});
  const caller={id:1,trusted:()=>trusted,confirm:async()=>{confirmations++;return allowed;}};
  try{
    assert.deepEqual(await session.handle({op:'status'},caller),{ok:true,data:{available:true,enabled:false}});
    assert.equal((await session.handle({op:'snapshot'},caller)).ok,false);
    assert.equal((await session.handle({op:'enable'},caller)).ok,false);assert.equal(opens,0);
    allowed=true;assert.equal((await session.handle({op:'enable'},caller)).ok,true);assert.equal(opens,1);
    const other={...caller,id:2,trusted:()=>false};
    assert.equal((await session.handle({op:'snapshot'},other)).ok,false);
    assert.equal((await session.handle({op:'add',link:'vless://invalid@vpn.example.com:443'},caller)).ok,false);
    assert.equal((await session.handle({op:'add',link:one+'&allowInsecure=1'},caller)).ok,false);
    const add=await session.handle({op:'add',link},caller);assert(add.ok);assert(!JSON.stringify(add).includes('synthetic-local-ipc'));
    const added=await f.vault.list();assert.equal(added.length,1);assert.deepEqual(Object.keys(added[0]).sort(),['id','protocol']);
    allowed=false;assert.equal((await session.handle({op:'remove',id:added[0].id},caller)).ok,false);assert.equal((await f.vault.list()).length,1);
    allowed=true;assert.equal((await session.handle({op:'add',link:one},caller)).ok,true);
    const route={mode:'tun',defaultAction:'direct',rules:[{kind:'app',value:'Game.EXE',action:'block'}]};
    assert.equal((await session.handle({op:'routing',routing:route},caller)).ok,true);assert.equal((await f.vault.routing()).rules[0].value,'game.exe');
    assert.equal((await session.handle({op:'remove',id:added[0].id},caller)).ok,true);
    assert.equal((await f.vault.list()).length,1);
    assert.equal((await session.handle({op:'erase'},caller)).ok,true);
    assert.deepEqual(await f.vault.list(),[]);assert.equal((await f.vault.routing()).rules.length,0);
    trusted=false;assert.equal((await session.handle({op:'enable'},caller)).ok,false);
    assert(confirmations>=5);
  }finally{await f.cleanup();}
});
test('revocation while confirmation pending prevents write; duplicate operation coalescing; no exception text leak',async()=>{
  const f=await fixture();const session=new LocalVpnSession(async()=>f.vault);
  const caller={id:1,trusted:()=>true,confirm:async()=>true};
  try{
    assert.equal((await session.handle({op:'enable'},caller)).ok,true);
    let resolve!:(allowed:boolean)=>void;
    const pending=session.handle({op:'add',link},{...caller,confirm:()=>new Promise(ok=>{resolve=ok;})});
    assert.equal((await session.handle({op:'add',link:one},caller)).ok,false);
    assert.equal((await session.handle({op:'disable'},caller)).ok,true);resolve(true);
    assert.equal((await pending).ok,false);assert.deepEqual(await f.vault.list(),[]);
    const broken=new LocalVpnSession(async()=>{throw new Error(link);});
    const result=await broken.handle({op:'enable'},caller);
    assert(!result.ok);assert(!JSON.stringify(result).includes('synthetic-local-ipc'));
  }finally{await f.cleanup();}
});
test('vault abort guard prevents commit after revocation during async encryption',async()=>{
  const f=await fixture();let allowed=true;
  try{
    const pending=f.vault.add(link,()=>allowed);allowed=false;
    await assert.rejects(pending,/недоступно/);
    assert.deepEqual(await f.vault.list(),[]);
    assert.deepEqual(await fs.readdir(f.directory),[]);
  }finally{await f.cleanup();}
});
