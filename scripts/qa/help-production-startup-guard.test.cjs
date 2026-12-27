'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {spawnSync}=require('node:child_process');
const {createHash}=require('node:crypto');
const {HELP_PRODUCTION_STARTUP_AUTHORIZED,diagnoseProductionHelpStartup,assertProductionHelpStartup,matchesReviewedOwnerPin,matchesReviewedRoute}=require('../../functions/help-production-startup-guard-draft.cjs');
const root=path.resolve(__dirname,'../..');
test('current-main source-only rebase intentionally lacks reviewed help hosting configuration; no dependency gate evaluated',()=>{
 const r=diagnoseProductionHelpStartup();assert.equal(HELP_PRODUCTION_STARTUP_AUTHORIZED,false);assert.equal(r.ready,false);
 assert.equal(r.dependencies.length,16);assert.equal(r.dependencies.filter(x=>x.integrity).length,15);
 assert.deepEqual(r.dependencies.filter(x=>!x.integrity).map(x=>x.source),['firebase.web.json']);
 assert.ok(r.dependencies.every(x=>x.gateMatches===null));assert.ok(r.blockers.includes('DEPENDENCY_GATES_NOT_EVALUATED'));
 assert.ok(r.blockers.includes('DEPENDENCY_INTEGRITY:firebase.web.json'));
 assert.ok(!r.blockers.some(x=>x.startsWith('DEPENDENCY_GATE:')));
 assert.ok(r.blockers.includes('PRODUCTION_COMPOSITION_MISSING'));assert.ok(r.blockers.includes('IMMUTABLE_OWNER_PIN_NOT_REVIEWED'));
 assert.throws(()=>assertProductionHelpStartup({authorized:true,ownerUid:'fake-owner',apiOrigin:'https://fake.invalid'}),{code:'HELP_STARTUP_BLOCKED'});
 assert.equal(JSON.stringify(r).includes('fake-owner'),false);assert.equal(Object.isFrozen(r),true);
});
test('startup process refuses even when arbitrary environment gates and fake pin supplied',()=>{
 const out=spawnSync(process.execPath,[path.join(root,'functions/help-production-startup-guard-draft.cjs')],{encoding:'utf8',env:{...process.env,ENABLE_OWN_LAUNCHER_GUIDANCE:'true',ENABLE_FIRST_PARTY_GUIDANCE_ROUTE:'true',HELP_PRODUCTION_STARTUP_AUTHORIZED:'true',FIREBASE_PUBLIC_SELF_READY:'true',OWNER_UID:'fake-owner',OWNER_PIN:'fake-secret',HOSTVDS_ORIGIN:'https://fake.invalid'}});
 assert.equal(out.status,78);assert.equal(out.stdout,'');const r=JSON.parse(out.stderr);assert.equal(r.ready,false);assert.ok(r.blockers.includes('EXPLICIT_PRODUCTION_AUTHORIZATION_MISSING'));assert.equal(out.stderr.includes('fake-secret'),false);assert.equal(out.stderr.includes('fake-owner'),false);assert.equal(out.stderr.includes('fake.invalid'),false);
});
test('entire dependency graph mismatch prevents evaluation, including imported child',t=>{
 const d=fs.mkdtempSync(path.join(os.tmpdir(),'timor-help-preflight-test-'));t.after(()=>fs.rmSync(d,{recursive:true,force:true}));
 const copy=p=>{const out=path.join(d,p);fs.mkdirSync(path.dirname(out),{recursive:true});fs.copyFileSync(path.join(root,p),out);};
 for(const dep of diagnoseProductionHelpStartup().dependencies)copy(dep.source);
 const guard='functions/help-production-startup-guard-draft.cjs';copy(guard);
 const marker=path.join(d,'unexpected-execution');
 fs.writeFileSync(path.join(d,'functions/help-private-pair-service-draft.cjs'),"require('node:fs').writeFileSync("+JSON.stringify(marker)+",'bad');module.exports={PRIVATE_HELP_PAIR_READY:true};\n");
 const out=spawnSync(process.execPath,[path.join(d,guard)],{encoding:'utf8'});assert.equal(out.status,78);assert.equal(fs.existsSync(marker),false);
 const r=JSON.parse(out.stderr);assert.ok(r.blockers.includes('DEPENDENCY_GATES_NOT_EVALUATED'));assert.ok(r.blockers.includes('DEPENDENCY_INTEGRITY:functions/help-private-pair-service-draft.cjs'));assert.ok(r.blockers.includes('DEPENDENCY_INTEGRITY:firebase.web.json'));assert.ok(r.dependencies.every(x=>x.gateMatches===null));
});
test('private pin comparison exact UID, Google subject digest, creation time, explicit reviewed fingerprint only',()=>{
 const pin={v:1,ownerUid:'synthetic-owner',googleSubjectSha256:'a'.repeat(64),createdAt:1000};
 const expected=createHash('sha256').update(JSON.stringify({createdAt:pin.createdAt,googleSubjectSha256:pin.googleSubjectSha256,ownerUid:pin.ownerUid,v:1})).digest('hex');
 assert.equal(matchesReviewedOwnerPin(pin,expected),true);
 for(const wrong of [null,{...pin,ownerUid:'other'},{...pin,googleSubjectSha256:'b'.repeat(64)},{...pin,createdAt:1001},{...pin,email:'synthetic@example.invalid'},{...pin,ownerUid:'timor-worker-v1'},Object.create(pin)])assert.equal(matchesReviewedOwnerPin(wrong,expected),false);
 assert.equal(matchesReviewedOwnerPin(pin,null),false);assert.equal(matchesReviewedOwnerPin(pin,'0'.repeat(64)),false);
 const accessor={...pin};Object.defineProperty(accessor,'ownerUid',{enumerable:true,get(){throw Error('must not execute');}});assert.equal(matchesReviewedOwnerPin(accessor,expected),false);
});
test('route profile exact reviewed synthetic HTTPS origin, first-party route and version, no fallback',()=>{
 const approved='https://help-fixture.example.invalid',p={projectId:'launcher-timor',appOrigin:'https://timurcall.web.app',appPath:'/help/',apiOrigin:approved,wire:'private-ledger-v1'};
 assert.equal(matchesReviewedRoute(p,approved),true);assert.equal(matchesReviewedRoute(p,null),false);
 for(const bad of [{...p,appOrigin:'null'},{...p,appOrigin:'https://timurcall.web.app.evil.invalid'},{...p,appPath:'/help/?x=1'},{...p,apiOrigin:approved+'/'},{...p,apiOrigin:'https://other.invalid'},{...p,wire:'legacy'},{...p,projectId:'other'},{...p,extra:true}])assert.equal(matchesReviewedRoute(bad,approved),false);
 for(const bad of ['file://','http://help-fixture.example.invalid','https://localhost','https://127.0.0.1','https://a:b@example.invalid','https://example.invalid:8443','https://example.invalid?q=x'])assert.equal(matchesReviewedRoute({...p,apiOrigin:bad},bad),false);
});
