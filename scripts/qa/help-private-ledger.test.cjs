'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {generateKeyPairSync,sign,createHash}=require('node:crypto');
const {DatabaseSync}=require('node:sqlite');
const {spawn}=require('node:child_process');
const {canonical,command}=require('../../functions/help-broker.cjs');
const {createDemoPrivateLedger,createProductionPrivateLedger,PRIVATE_HELP_LEDGER_READY}=require('../../functions/help-private-ledger-draft.cjs');
const subject=createHash('sha256').update('synthetic-google-subject').digest('hex');
const denied=/Private help ledger unavailable/;
function fixture(t){
 const directory=fs.mkdtempSync(path.join(os.tmpdir(),'timor-help-ledger-demo-'));fs.chmodSync(directory,0o700);
 let now=Date.now(),clock=()=>now;const stores=[];
 const open=(initialize=false)=>{const a=createDemoPrivateLedger({directory,initialize,clock});stores.push(a);return a;};
 const store=open(true),boot=store.start().result.boot;
 const owner={verified:true,uid:'synthetic-owner',role:'helper',authTime:Math.floor(now/1000),googleSubjectSha256:subject};
 const host={verified:true,uid:'synthetic-host',role:'host',authTime:owner.authTime,googleSubjectSha256:null};
 const pin={v:1,ownerUid:owner.uid,googleSubjectSha256:subject,createdAt:now};
 const rev=()=>store.snapshot().revision;
 store.enroll(rev(),pin,{verified:true,uid:owner.uid,googleSubjectSha256:subject});
 const register=a=>{const {publicKey,privateKey}=generateKeyPairSync('ec',{namedCurve:'prime256v1'});const d=store.register(rev(),a,publicKey.export({format:'jwk'})).result;return{...d,privateKey,a,seq:0};};
 const h=register(host),o=register(owner);
 const signed=(d,op,payload,sequence=d.seq+1)=>({action:'command',op,device:d.device,generation:d.generation,seq:sequence,at:now,payload,signature:sign('sha256',Buffer.from(canonical(command(d.a.uid,d.device,d.generation,sequence,now,op,payload))),{key:d.privateKey,dsaEncoding:'ieee-p1363'}).toString('base64url')});
 const send=(d,op,payload)=>{const x=signed(d,op,payload),r=store.command(rev(),d.a,x);d.seq++;return r.result;};
 const requested=send(h,'request',{ownerUid:owner.uid}),scope=requested.scope,p={request:scope.request,generation:scope.generation};
 t.after(()=>{for(const a of stores)a.close();fs.rmSync(directory,{recursive:true,force:true});});
 return {store,open,boot,owner,host,pin,h,o,scope,p,rev,signed,send,clock,directory,advance:ms=>{now+=ms;}};
}
test('real signed consent, replay, pause, stop exact scope; cannot reanimate',t=>{
 const f=fixture(t),{store,h,o,send,scope,p,rev}=f;
 assert.throws(()=>send(o,'consent',p),denied);
 assert.throws(()=>store.command(rev(),h.a,{...f.signed(h,'heartbeat',p),signature:'A'.repeat(86)}),denied);
 assert.throws(()=>store.command(rev(),o.a,f.signed(h,'heartbeat',p)),denied);
 assert.equal(send(o,'accept',p).phase,'helper-accepted');assert.equal(send(h,'consent',p).phase,'active');
 assert.throws(()=>store.command(rev(),h.a,f.signed(h,'heartbeat',p,h.seq)),denied);
 assert.equal(send(h,'pause',p).phase,'paused');assert.equal(send(h,'resume',p).phase,'active');
 assert.equal(store.retire({...scope,generation:'other'}).result,false);assert.equal(store.readCurrent(scope).phase,'active');
 assert.equal(send(h,'stop',p),null);assert.equal(store.readCurrent(scope),null);
 assert.throws(()=>send(h,'consent',p),denied);
 const fresh=send(h,'request',{ownerUid:f.owner.uid});assert.notEqual(fresh.scope.generation,scope.generation);assert.equal(store.retire(scope).result,false);
});
test('restart preserves immutable pin, fences old writer, invalidates devices and session',t=>{
 const f=fixture(t);f.send(f.o,'accept',f.p);f.send(f.h,'consent',f.p);
 const before=f.store.snapshot().result,b=f.open(),newBoot=b.start().result.boot;
 assert.equal(newBoot,f.boot+1);assert.deepEqual(b.snapshot().result.pin,f.pin);assert.equal(b.readCurrent(f.scope),null);
 assert.deepEqual(b.snapshot().result.devices,{});assert.equal(b.snapshot().result.counter,before.counter);
 assert.throws(()=>f.store.readCurrent(f.scope),denied);assert.throws(()=>f.store.retire(f.scope),denied);
 assert.throws(()=>b.enroll(b.snapshot().revision,{...f.pin,ownerUid:'different-owner'},{verified:true,uid:'different-owner',googleSubjectSha256:subject}),denied);
 assert.throws(()=>f.open().attach(f.boot),denied);
 const next=b.register(b.snapshot().revision,f.host,require('node:crypto').createPublicKey(f.h.privateKey).export({format:'jwk'})).result;
 assert.notEqual(next.device,f.h.device);
});
test('expiry persisted by reading; backwards clock, stale signed commands and old scope denied',t=>{
 const f=fixture(t);f.send(f.o,'accept',f.p);f.send(f.h,'consent',f.p);
 f.advance(5000);assert.throws(()=>f.send(f.h,'heartbeat',f.p),denied);assert.equal(f.store.readCurrent(f.scope),null);f.advance(-1);
 assert.throws(()=>f.store.readCurrent(f.scope),denied);f.advance(1);
 assert.throws(()=>f.send(f.h,'heartbeat',f.p),denied);
 f.advance(900000);f.store.cleanup();assert.deepEqual(f.store.snapshot().result.devices,{});
});
test('corruption, permission, wrong identity/pin, missing store fail closed',t=>{
 const f=fixture(t);const {store,rev,owner,pin,h,directory}=f;
 const key=require('node:crypto').createPublicKey(h.privateKey).export({format:'jwk'});
 assert.throws(()=>store.register(rev(),{...owner,uid:'replacement-owner'},key),denied);
 assert.throws(()=>store.register(rev(),{...owner,googleSubjectSha256:'0'.repeat(64)},key),denied);
 assert.throws(()=>store.enroll(rev(),pin,{verified:true,uid:owner.uid,googleSubjectSha256:subject}),denied);
 const filename=path.join(directory,'ledger.sqlite');const raw=new DatabaseSync(filename);
 raw.prepare('UPDATE ledger SET body=? WHERE id=1').run('{}');raw.close();
 assert.throws(()=>store.snapshot(),denied);assert.throws(()=>f.open(),denied);
 fs.chmodSync(filename,0o644);assert.throws(()=>f.open(),denied);fs.chmodSync(filename,0o600);
 assert.throws(()=>createDemoPrivateLedger({directory:path.join(directory,'missing')}));assert.equal(PRIVATE_HELP_LEDGER_READY,false);assert.throws(createProductionPrivateLedger,denied);
});
test('independent process CAS: one exact same revision commit, one fail',async t=>{
 const f=fixture(t),revision=f.rev(),file=path.resolve(__dirname,'../../functions/help-private-ledger-draft.cjs'),at=f.clock();
 // Each worker independently attaches only to the fixture boot, then races one
 // valid signed accept using the same revision. No socket or real credentials.
 const x=f.signed(f.o,'accept',f.p);
 const code=`const {createDemoPrivateLedger}=require(process.argv[1]);const [directory,boot,at,revision,actor,data]=JSON.parse(process.argv[2]);let s;try{s=createDemoPrivateLedger({directory,clock:()=>at});s.attach(boot);s.command(revision,actor,data);process.stdout.write('WIN');}catch{process.stdout.write('DENY');}finally{s?.close();}`;
 const run=()=>new Promise((resolve,reject)=>{const proc=spawn(process.execPath,['-e',code,file,JSON.stringify([f.directory,f.boot,at,revision,f.o.a,x])],{stdio:['ignore','pipe','pipe']});let out='';proc.stdout.on('data',d=>out+=d);proc.on('error',reject);proc.on('exit',c=>c===0?resolve(out):reject(Error('worker failed')));});
 assert.deepEqual((await Promise.all([run(),run()])).sort(),['DENY','WIN']);assert.equal(f.store.readCurrent(f.scope).phase,'helper-accepted');
});
test('abrupt child exit before SQLite COMMIT leaves committed state intact',async t=>{
 const f=fixture(t),before=f.store.snapshot().result,filename=path.join(f.directory,'ledger.sqlite');
 const code="const {DatabaseSync}=require('node:sqlite');const d=new DatabaseSync(process.argv[1]);d.exec('BEGIN IMMEDIATE');d.prepare('UPDATE ledger SET body=? WHERE id=1').run('{}');process.exit(17);";
 const exit=await new Promise((resolve,reject)=>{const p=spawn(process.execPath,['-e',code,filename],{stdio:'ignore'});p.on('error',reject);p.on('exit',resolve);});
 assert.equal(exit,17);assert.deepEqual(f.store.snapshot().result,before);assert.equal(f.store.readCurrent(f.scope).phase,'requested');
});
