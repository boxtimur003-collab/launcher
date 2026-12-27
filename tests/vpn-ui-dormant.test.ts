import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {VpnAccountBoundary,isVpnForeground} from '../src/main/vpn/accountBoundary';
import {lockedAccountVpnRequest} from '../src/main/vpn/accountLock';
import {VpnPreviewEpoch} from '../src/shared/vpnPreviewEpoch';

test('dormant native account boundary still locks synchronously and rejects stale revision',()=>{
 let stops=0;const state=new VpnAccountBoundary(()=>{stops++;});
 assert.equal(state.ready(),false);assert.equal(state.acknowledge(),false);
 state.reset();assert.equal(state.ready(),false);assert.equal(state.acknowledge(),true);
 const old=state.capture();assert.equal(state.current(old),true);
 state.reset();assert.equal(stops,3);assert.equal(state.ready(),false);assert.equal(state.current(old),false);
 const good={tracked:true,current:true,visible:true,focused:true,minimized:false,destroyed:false};assert.equal(isVpnForeground(good),true);
 for(const field of Object.keys(good) as (keyof typeof good)[])assert.equal(isVpnForeground({...good,[field]:!good[field]}),false);
});
test('read-only renderer epoch rejects stale account, failed reset and cannot authorize provider',()=>{
 const a={},b={},s=new VpnPreviewEpoch<object>();const old=s.begin(a,a,()=>true)!;
 assert.equal(s.complete(a,a,old),true);assert.equal(s.visible(),true);
 s.reset(()=>true);assert.equal(s.visible(),false);assert.equal(s.complete(a,a,old),false);
 const next=s.begin(b,b,()=>true)!;assert.equal(s.complete(a,b,next),false);assert.equal(s.complete(b,b,next),true);
 assert.equal(s.reset(()=>false),false);assert.equal(s.visible(),false);assert.equal(s.begin(b,b,()=>true),null);
 assert.deepEqual(lockedAccountVpnRequest({op:'status'}),{ok:true,data:{available:false,enabled:false}});
 for(const op of ['enable','snapshot','add','check','connect','disconnect','proxy-access','routing','ready'])assert.equal(lockedAccountVpnRequest({op}).ok,false);
});
test('restored UI and account source remain unmounted, no bridge installation or production auth changes',()=>{
 const read=(p:string)=>readFileSync(p,'utf8');
 const api=read('src/shared/api.ts'),boundary=read('src/renderer/social/localVpnAccountBoundary.ts'),preview=read('src/renderer/pages/VpnPreview.tsx');
 assert.match(api,/import type \{LocalVpnApi\} from '\.\/vpnLocalApi';/);
 assert.match(api,/vpn\?: LocalVpnApi;/);
 assert.match(boundary,/localVpnAccountReady=\(\)=>false/);
 assert.match(boundary,/beforeAuthStateChanged\(auth,\(\)=>\{resetLocalVpnAccountAccess\(\);\}/);
 assert.doesNotMatch(boundary,/acknowledgeAccountAccess\(|resetJvmApprovals|throw new Error/);
 assert.match(preview,/if\(!current\(\)\)return .*Локальный доступ VPN закрыт/);
 for(const source of [preview,boundary])assert.doesNotMatch(source,/\b(fetch|XMLHttpRequest|WebSocket|localStorage|sessionStorage|indexedDB|ipcRenderer|openExternal|console)\b/);
 assert.match(preview,/field\.value\s*=\s*''/);
 assert.match(preview,/if\(api&&localVpnAccountReady\(\)\)/);
 for(const p of ['src/renderer/App.tsx','src/renderer/social/Gate.tsx','src/renderer/social/SocialProvider.tsx','src/renderer/pages/About.tsx','src/renderer/components/Sidebar.tsx'])assert.doesNotMatch(read(p),/localVpnAccountBoundary|<VpnPreview\b|<VpnReadiness\b|installLocalVpnAccountBoundary/);
 const main=read('src/main/index.ts');assert.doesNotMatch(main,/registerLocalVpnIpc|installLocalVpnIpc/);
});
