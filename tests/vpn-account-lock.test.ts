import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {lockedAccountVpnRequest} from '../src/main/vpn/accountLock';
import {canShowVpnReadiness} from '../src/shared/vpnReadiness';

test('production lock exposes only fixed categorical statuses and no profile material',()=>{
  assert.deepEqual(lockedAccountVpnRequest({op:'status'}),{ok:true,data:{available:false,enabled:false}});
  assert.deepEqual(lockedAccountVpnRequest({op:'connection'}),{ok:true,data:{available:false,state:'unavailable'}});
  assert.deepEqual(lockedAccountVpnRequest({op:'disable'}),{ok:true,data:{available:false,enabled:false}});
  const profile='a'.repeat(32);
  const marker='synthetic-profile-secret';
  for(const raw of [
    {op:'enable'}, {op:'snapshot'}, {op:'erase'}, {op:'add',link:'https://example.test/'+marker},
    {op:'remove',id:profile}, {op:'check',id:profile}, {op:'connect',id:profile}, {op:'disconnect'},
    {op:'proxy-access'}, {op:'routing',routing:{mode:'proxy',defaultAction:'direct',rules:[]}},
    {op:'status',uid:marker}, {op:'status',receipt:marker}, {op:'ready'}, null, []
  ]){
    const reply=lockedAccountVpnRequest(raw);
    assert.deepEqual(reply,{ok:false,error:'VPN закрыт до проверки привязки аккаунта.'});
    assert.doesNotMatch(JSON.stringify(reply),new RegExp(marker));
  }
});

test('read-only Windows tab disappears on logout, unresolved Gate, or non-Windows',()=>{
  assert.equal(canShowVpnReadiness('Win32',true,true),true);
  assert.equal(canShowVpnReadiness('Win32',true,false),false);
  assert.equal(canShowVpnReadiness('Win32',false,true),false);
  assert.equal(canShowVpnReadiness('Linux x86_64',true,true),false);
  assert.equal(canShowVpnReadiness('MacIntel',true,true),false);
});

test('production IPC never opens legacy shared Windows vault or approves renderer ready; preview never requests native secrets',()=>{
 const ipc=readFileSync('src/main/vpn/localIpc.ts','utf8');
 const gate=readFileSync('src/renderer/social/localVpnAccountBoundary.ts','utf8');
 const app=readFileSync('src/renderer/App.tsx','utf8');
 const sidebar=readFileSync('src/renderer/components/Sidebar.tsx','utf8');
 const about=readFileSync('src/renderer/pages/About.tsx','utf8');
 assert.doesNotMatch(ipc,/LocalVpnSession|makeWindowsVpnVault|session\.handle|boundary\.acknowledge/);
 assert.match(ipc,/args\.length===1&&args\[0\]==='reset'/);
 assert.match(ipc,/return lockedAccountVpnRequest\(args\[0\]\)/);
 assert.match(gate,/epoch\.reset\(revokeLockedNative\)/);
 const core=readFileSync('src/shared/vpnPreviewEpoch.ts','utf8');assert.match(core,/this\.epoch\+\+;this\.gatePreviewOpen=false;this\.observed=null/);
 assert.doesNotMatch(gate,/acknowledgeAccountAccess\(/);
 assert.match(app,/L\.page==='vpn'&&vpnVisible&&<VpnReadiness/);
 assert.doesNotMatch(app,/<VpnPreview/);
 for(const renderer of [app,sidebar,about])assert.match(renderer,/canShowVpnReadiness\(/);
 assert.doesNotMatch(about,/api\.enable\(|api\.status\(/);
});
