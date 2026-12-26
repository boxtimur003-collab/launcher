import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {VpnAccountBoundary,isVpnForeground} from '../src/main/vpn/accountBoundary';

test('account transition locks immediately, stale revisions never become ready after acknowledgement, no implicit vault enable',()=>{
 let revoked=0;const state=new VpnAccountBoundary(()=>{revoked++;});
 assert.equal(state.ready(),false);assert.equal(state.acknowledge(),false);assert.equal(revoked,0);
 state.reset();assert.equal(revoked,1);assert.equal(state.ready(),false);assert.equal(state.acknowledge(),true);assert.equal(revoked,2);
 const a=state.capture();assert.equal(state.current(a),true);assert.equal(state.acknowledge(),false);
 state.reset();assert.equal(state.current(a),false);assert.equal(state.ready(),false);assert.equal(state.acknowledge(),true);assert.equal(state.current(a),false);assert.equal(state.current(state.capture()),true);
 state.reset();assert.equal(state.ready(),false);
});
test('exact tracked current visible foreground window only, every negative condition denies',()=>{
 const good={tracked:true,current:true,visible:true,focused:true,minimized:false,destroyed:false};assert.equal(isVpnForeground(good),true);
 for(const field of Object.keys(good) as (keyof typeof good)[])assert.equal(isVpnForeground({...good,[field]:!good[field]}),false);
});

test('read-only Gate visibility stays subordinate to existing authentication, with no JVM/Qwen dependencies',()=>{
 const gate=readFileSync('src/renderer/social/Gate.tsx','utf8'),boundary=readFileSync('src/renderer/social/localVpnAccountBoundary.ts','utf8');
 const verify=gate.slice(gate.indexOf('const verify ='),gate.indexOf('useEffect(() =>',gate.indexOf('const verify =')));
 assert.ok(verify.indexOf('beginLocalVpnGateVerification')<verify.indexOf('await checkAccess(u)'));
 assert.ok(verify.indexOf('await checkAccess(u)')<verify.indexOf('completeLocalVpnGateVerification'));
 assert.match(verify,/current===generation.current&&auth.currentUser===u&&result==='open'&&vpnEpoch!==null/);
 assert.match(gate,/setAccess\(u\s*&&!\s*isOwner\(u\)\s*\?\s*'checking'\s*:\s*'open'\)/);
 const pin=gate.slice(gate.indexOf('const enter ='),gate.indexOf("if (access === 'checking'"));
 assert.ok(pin.indexOf("setDoc(doc(db, 'gateOk'")<pin.indexOf('completeLocalVpnGateVerification'));
 assert.match(boundary,/beforeAuthStateChanged\(auth,\(\)=>\{resetLocalVpnAccountAccess\(\);\}/);
 assert.doesNotMatch(boundary,/acknowledgeAccountAccess\(|resetJvmApprovals|throw new Error/);
 const social=readFileSync('src/renderer/social/SocialProvider.tsx','utf8');
 assert.match(social,/async logout\(\) \{\s*resetLocalVpnAccountAccess\(\);/);
});
