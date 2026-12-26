import test from 'node:test';
import assert from 'node:assert/strict';
import {ACCOUNT_VPN_SYNC_ENABLED,generateAccountVpnKey,generateVpnRecoveryCode,sealAccountProfile,openAccountProfile,makeRecoveryEnvelope,recoverAccountKey,AccountVaultEpochDraft} from '../src/main/vpn/accountVaultCryptoDraft';

const id='a'.repeat(32),keyId='b'.repeat(32),user={uid:'fixture-user',keyId};
const binding={...user,profileId:id,revision:1};
const profile={id,protocol:'Подписка',link:'https://example.com/synthetic-vpn-fixture'};
const fail=()=>/Защищённые данные VPN недоступны/;
test('draft remains disabled; encrypted per-profile record contains no link or raw key',()=>{
  assert.equal(ACCOUNT_VPN_SYNC_ENABLED,false);
  const k=generateAccountVpnKey();try{
    const a=sealAccountProfile(k,binding,profile),b=sealAccountProfile(k,binding,profile);
    assert.deepEqual(Object.keys(a).sort(),['body','nonce','tag','v']);
    assert.notEqual(a.nonce,b.nonce);assert.notEqual(a.body,b.body);
    assert.ok(!JSON.stringify(a).includes(profile.link));
    assert.deepEqual(openAccountProfile(k,binding,a),profile);
  }finally{k.fill(0);}
});
test('UID, key id, profile id, revision, tampering and wrong key fail closed',()=>{
  const k=generateAccountVpnKey(),wrong=generateAccountVpnKey();
  try{
    const a=sealAccountProfile(k,binding,profile);
    for(const bind of [{...binding,uid:'other-user'},{...binding,keyId:'c'.repeat(32)},{...binding,profileId:'d'.repeat(32)},{...binding,revision:2}])
      assert.throws(()=>openAccountProfile(k,bind,a),fail());
    for(const field of ['body','tag','nonce'] as const){
      const changed=Buffer.from(a[field],'base64url');changed[0]^=1;
      assert.throws(()=>openAccountProfile(k,binding,{...a,[field]:changed.toString('base64url')}),fail());
    }
    assert.throws(()=>openAccountProfile(wrong,binding,a),fail());
    for(const bad of [{...a,v:2},{...a,extra:true},{...a,body:'a'.repeat(50000)},{...a,tag:a.tag+'='}])
      assert.throws(()=>openAccountProfile(k,binding,bad),fail());
    assert.throws(()=>sealAccountProfile(k,binding,{...profile,id:'d'.repeat(32)}),fail());
    assert.throws(()=>sealAccountProfile(k,binding,{...profile,link:'file:///fixture'}),fail());
    assert.throws(()=>sealAccountProfile(k,binding,{...profile,protocol:'VLESS'}),fail());
  }finally{k.fill(0);wrong.fill(0);}
});
test('generated recovery code, strict canonical input, snapshot, KDF serialization and attempt cap',async()=>{
  const k=generateAccountVpnKey(),wrong=generateVpnRecoveryCode();
  let code:Buffer|undefined;
  try{
    const generated=await makeRecoveryEnvelope(k,user);code=generated.code;const wrapped=generated.envelope;
    assert.equal(code.length,32);assert.ok(!JSON.stringify(wrapped).includes(k.toString('base64url')));
    assert.ok(!JSON.stringify(wrapped).includes(code.toString('ascii')));
    const restored=await recoverAccountKey(user,wrapped,code);
    try{assert.deepEqual(restored,k);}finally{restored.fill(0);}
    const mutable={...wrapped};
    const pending=recoverAccountKey(user,mutable,code);
    mutable.body='A'.repeat(43);mutable.nonce='A'.repeat(16);
    await assert.rejects(recoverAccountKey(user,wrapped,code),fail()); // busy; no queued KDF
    const saved=await pending;try{assert.deepEqual(saved,k);}finally{saved.fill(0);}
    await assert.rejects(recoverAccountKey(user,wrapped,wrong),fail());
    await assert.rejects(recoverAccountKey({...user,uid:'other-user'},wrapped,code),fail());
    await assert.rejects(recoverAccountKey(user,{...wrapped,kdf:'evil'},code),fail());
    await assert.rejects(recoverAccountKey(user,{...wrapped,body:'a'.repeat(10000)},code),fail());
    for(const bad of [Buffer.from('x'.repeat(24)),Buffer.from('x'.repeat(31)),Buffer.from('x'.repeat(33)),
      Buffer.from('='.repeat(32)),Buffer.alloc(32,0xc1)])
      await assert.rejects(recoverAccountKey(user,wrapped,bad),fail());
    const last=await recoverAccountKey(user,wrapped,code);last.fill(0);
    await assert.rejects(recoverAccountKey(user,wrapped,code),fail()); // six starts/60s reached
  }finally{k.fill(0);code?.fill(0);wrong.fill(0);}
});
const principal=()=>({uid:'fixture-user',session:'c'.repeat(32),expiresAt:Date.now()+60000,gateOpen:true,vpnAllowed:true});
test('auth absent, Gate closed and capability denied do not issue leases',async()=>{
  for(const p of [null,{...principal(),gateOpen:false},{...principal(),vpnAllowed:false},{...principal(),expiresAt:Date.now()-1}]){
    let revoked=0;const g=new AccountVaultEpochDraft(async()=>p,()=>{revoked++;return true;});
    await assert.rejects(g.begin(),fail());assert.equal(revoked,1);
  }
});
test('lease forgery, account switch, token failure and logout revoke',async()=>{
  let p=principal(),revoked=0;const g=new AccountVaultEpochDraft(async()=>p,()=>{revoked++;return true;});
  const lease=await g.begin();
  assert.ok(Object.isFrozen(lease));assert.equal(g.current({...lease}),false);
  assert.equal(await g.recheck(lease),true);
  p={...p,uid:'other-user'};assert.equal(await g.recheck(lease),false);assert.equal(g.current(lease),false);
  const next=await g.begin();p={...p,vpnAllowed:false};assert.equal(await g.recheck(next),false);
  assert.equal(revoked,2);g.revoke();assert.equal(revoked,3);
  const broken=new AccountVaultEpochDraft(async()=>{throw new Error('synthetic token error');},()=>{revoked++;return true;});
  await assert.rejects(broken.begin(),fail());assert.equal(revoked,4);
});
test('pending verification cannot reopen a logged-out generation',async()=>{
  let resolve!: (p:ReturnType<typeof principal>)=>void;
  const g=new AccountVaultEpochDraft(()=>new Promise(r=>{resolve=r;}),()=>true);
  const pending=g.begin();g.revoke();resolve(principal());
  await assert.rejects(pending,fail());
});

test('unconfirmed provider stop/key wipe permanently locks this draft generation',async()=>{
  let attempts=0;const g=new AccountVaultEpochDraft(async()=>principal(),()=>{attempts++;return false;});
  const lease=await g.begin();g.revoke();
  assert.equal(g.current(lease),false);await assert.rejects(g.begin(),fail());
  assert.equal(attempts,1);
});

test('idle expiry timer revokes lease even without operations',async()=>{
  let revoked=0;
  const g=new AccountVaultEpochDraft(async()=>({...principal(),expiresAt:Date.now()+25}),()=>{revoked++;return true;});
  const lease=await g.begin();
  await new Promise<void>(resolve=>setTimeout(resolve,70));
  assert.equal(revoked,1);assert.equal(g.current(lease),false);
});
