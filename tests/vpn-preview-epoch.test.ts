import {test} from 'node:test';
import assert from 'node:assert/strict';
import {VpnPreviewEpoch} from '../src/shared/vpnPreviewEpoch';
test('current Gate only, pending old account cannot resurrect, logout closes immediately',()=>{
 const a={},b={},s=new VpnPreviewEpoch<object>();let stops=0;const revoke=()=>{stops++;return true;};
 assert.equal(s.visible(),false);const first=s.begin(a,a,revoke);assert.notEqual(first,null);assert.equal(s.complete(a,a,first!),true);assert.equal(s.visible(),true);
 s.reset(revoke);assert.equal(s.visible(),false);assert.equal(s.complete(a,a,first!),false);assert.equal(s.begin(a,b,revoke),null);
 const second=s.begin(b,b,revoke);assert.notEqual(second,null);assert.equal(s.complete(a,b,second!),false);assert.equal(s.complete(b,b,second!),true);assert.equal(s.visible(),true);assert.equal(stops,3);
});
test('reset rejection/exception permanently closes optional preview, never throws into Firebase auth',()=>{
 for(const fail of [()=>false,()=>{throw Error('fixture');}]){
  const a={},s=new VpnPreviewEpoch<object>();const first=s.begin(a,a,()=>true);assert(s.complete(a,a,first!));assert.equal(s.reset(fail),false);assert.equal(s.visible(),false);assert.equal(s.begin(a,a,()=>true),null);assert.equal(s.complete(a,a,first!),false);
 }
});
