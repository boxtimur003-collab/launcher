import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {createCipheriv,createDecipheriv,randomBytes} from 'node:crypto';
import {LocalVpnSession} from '../src/main/vpn/localSession';
import {VpnAccountBoundary} from '../src/main/vpn/accountBoundary';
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
  const caller={id:1,foreground:()=>true,trusted:()=>trusted,confirm:async()=>{confirmations++;return allowed;}};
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
  const caller={id:1,foreground:()=>true,trusted:()=>true,confirm:async()=>true};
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

test('manual profile check is local only, denies access before enable or after revoke, returns categorical status',async()=>{
  const f=await fixture();const session=new LocalVpnSession(async()=>f.vault);
  const caller={id:1,foreground:()=>true,trusted:()=>true,confirm:async()=>true};
  try{
    const direct=await f.vault.add(one),subscription=await f.vault.add(link);
    assert.equal((await session.handle({op:'check',id:direct.id},caller)).ok,false);
    assert.equal((await session.handle({op:'enable'},caller)).ok,true);
    assert.deepEqual(await session.handle({op:'check',id:direct.id},caller),{ok:true,data:{status:'validated-offline'}});
    assert.deepEqual(await session.handle({op:'check',id:subscription.id},caller),{ok:true,data:{status:'subscription-unavailable'}});
    assert.equal((await session.handle({op:'check',id:'f'.repeat(32)},caller)).ok,false);
    assert.equal(decodeVpnRequest({op:'check',id:direct.id,link:one}),null);
    session.revoke();assert.equal((await session.handle({op:'check',id:direct.id},caller)).ok,false);
  }finally{await f.cleanup();}
});

test('dormant connection IPC never prompts or returns proxy access; disable remains local',async()=>{
  const f=await fixture();let prompts=0;const session=new LocalVpnSession(async()=>f.vault);
  const caller={id:1,foreground:()=>true,trusted:()=>true,confirm:async()=>{prompts++;return true;}};
  try{
    const profile=await f.vault.add(one);
    assert.deepEqual(await session.handle({op:'connection'},caller),{ok:true,data:{available:false,state:'unavailable'}});
    assert.equal((await session.handle({op:'enable'},caller)).ok,true);assert.equal(prompts,1);
    assert.equal((await session.handle({op:'connect',id:profile.id},caller)).ok,false);
    assert.equal((await session.handle({op:'disconnect'},caller)).ok,false);
    assert.equal((await session.handle({op:'proxy-access'},caller)).ok,false);assert.equal(prompts,1);
    assert.equal((await session.handle({op:'disable'},caller)).ok,true);
  }finally{await f.cleanup();}
});

test('foreground must stay focused before and after consent; hidden and post-dialog blur never mutate vault',async()=>{
  const f=await fixture();let foreground=false,prompts=0,blur=false;
  const session=new LocalVpnSession(async()=>f.vault);
  const caller={id:1,trusted:()=>true,foreground:()=>foreground,confirm:async()=>{prompts++;if(blur)foreground=false;return true;}};
  try{
    assert.equal((await session.handle({op:'enable'},caller)).ok,false);assert.equal(prompts,0);
    foreground=true;blur=true;assert.equal((await session.handle({op:'enable'},caller)).ok,false);assert.equal(prompts,1);
    foreground=true;blur=false;assert.equal((await session.handle({op:'enable'},caller)).ok,true);
    blur=true;assert.equal((await session.handle({op:'add',link:one},caller)).ok,false);assert.deepEqual(await f.vault.list(),[]);
    foreground=true;blur=false;const profile=await f.vault.add(one);
    foreground=false;assert.equal((await session.handle({op:'remove',id:profile.id},caller)).ok,false);assert.equal((await session.handle({op:'erase'},caller)).ok,false);
    foreground=true;blur=true;assert.equal((await session.handle({op:'erase'},caller)).ok,false);assert.equal((await f.vault.list()).length,1);
  }finally{await f.cleanup();}
});

 test('same-window account change aborts pending write and requires a fresh native enable',async()=>{
 const f=await fixture();const session=new LocalVpnSession(async()=>f.vault);const boundary=new VpnAccountBoundary(()=>session.revoke());
 const caller=(confirm:()=>Promise<boolean>=async()=>true)=>{const revision=boundary.capture();return{id:1,trusted:()=>boundary.current(revision),foreground:()=>true,confirm};};
 try{
  boundary.reset();assert(boundary.acknowledge());assert((await session.handle({op:'enable'},caller())).ok);
  let approve!:(value:boolean)=>void;const pending=session.handle({op:'add',link:one},caller(()=>new Promise(resolve=>{approve=resolve;})));
  boundary.reset();assert.equal((await session.handle({op:'snapshot'},caller())).ok,false);assert(boundary.acknowledge());approve(true);assert.equal((await pending).ok,false);
  assert.deepEqual(await f.vault.list(),[]);assert.equal((await session.handle({op:'snapshot'},caller())).ok,false);assert((await session.handle({op:'enable'},caller())).ok);
 }finally{await f.cleanup();}
});

test('synthetic JSON import requires local consent, exposes fixed metadata only, refuses XHTTP before consent, and revokes pending JSON import',async()=>{
 const f=await fixture();const session=new LocalVpnSession(async()=>f.vault);let confirmations=0;
 const caller={id:1,foreground:()=>true,trusted:()=>true,confirm:async()=>{confirmations++;return true;}};
 const profile=JSON.stringify({type:'hysteria2',server:'vpn.example.com',server_port:443,password:'synthetic-json-private',tls:{enabled:true,server_name:'vpn.example.com',insecure:false}});
 try{
  assert.equal((await session.handle({op:'add',link:profile},caller)).ok,false);
  assert.equal((await session.handle({op:'enable'},caller)).ok,true);
  assert.deepEqual(await session.handle({op:'add',link:one.replace('type=tcp','type=xhttp')},caller),{ok:false,error:'XHTTP не поддерживается ядром sing-box 1.14.11.'});assert.equal(confirmations,1);
  const added=await session.handle({op:'add',link:profile},caller);assert(added.ok);assert(!JSON.stringify(added).includes('synthetic-json-private'));assert.equal(confirmations,2);
  const meta=await f.vault.list();assert.equal(meta.length,1);assert.equal(meta[0].protocol,'Hysteria2');
  assert.deepEqual(await session.handle({op:'check',id:meta[0].id},caller),{ok:true,data:{status:'validated-offline'}});
  let accept!:(v:boolean)=>void;const pending=session.handle({op:'add',link:profile.replace('synthetic-json-private','synthetic-next-private')},{...caller,confirm:()=>new Promise(r=>{accept=r;})});
  session.revoke();accept(true);assert.equal((await pending).ok,false);assert.equal((await f.vault.list()).length,1);assert.equal((await session.handle({op:'snapshot'},caller)).ok,false);
 }finally{await f.cleanup();}
});
