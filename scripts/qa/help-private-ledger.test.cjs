'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {generateKeyPairSync,sign,createHash}=require('node:crypto');
const {DatabaseSync}=require('node:sqlite');
const {spawn}=require('node:child_process');
const {canonical,command,registration}=require('../../functions/help-broker.cjs');
const {createDemoPrivateLedger,createProductionPrivateLedger,PRIVATE_HELP_LEDGER_READY}=require('../../functions/help-private-ledger-draft.cjs');
const subject=createHash('sha256').update('synthetic-google-subject').digest('hex');
const denied=/Private help ledger unavailable/;
function proof(purpose,a,challenge,key,privateKey){
 const message=purpose==='enroll'?['timor-help-private-enrollment/v1',a.uid,a.authTime,a.googleSubjectSha256,challenge.challenge,challenge.nonce,key]:registration(a.uid,challenge.challenge,challenge.nonce,key);
 return {challenge:challenge.challenge,nonce:challenge.nonce,signature:sign('sha256',Buffer.from(canonical(message)),{key:privateKey,dsaEncoding:'ieee-p1363'}).toString('base64url')};
}
function pair(){const {publicKey,privateKey}=generateKeyPairSync('ec',{namedCurve:'prime256v1'});return {key:publicKey.export({format:'jwk'}),privateKey};}
function issue(store,purpose,a,k){return store.issueChallenge(store.snapshot().revision,purpose,a,k.key).result;}
function consume(store,purpose,a,c,k){return store.consumeChallenge(store.snapshot().revision,purpose,a,proof(purpose,a,c,k.key,k.privateKey)).result;}
function fixture(t){
 const directory=fs.mkdtempSync(path.join(os.tmpdir(),'timor-help-ledger-demo-'));fs.chmodSync(directory,0o700);
 let now=Date.now(),clock=()=>now;const stores=[];
 const open=(initialize=false)=>{const a=createDemoPrivateLedger({directory,initialize,clock});stores.push(a);return a;};
 const store=open(true),boot=store.start().result.boot;
 const owner={verified:true,uid:'synthetic-owner',role:'helper',authTime:Math.floor(now/1000),googleSubjectSha256:subject};
 const host={verified:true,uid:'synthetic-host',role:'host',authTime:owner.authTime,googleSubjectSha256:null};
 const pin={v:1,ownerUid:owner.uid,googleSubjectSha256:subject,createdAt:now};
 const rev=()=>store.snapshot().revision;
 const k=pair(),c=issue(store,'enroll',owner,k);assert.deepEqual(consume(store,'enroll',owner,c,k),{created:true});
 const register=a=>{const k=pair(),c=issue(store,'device',a,k),d=consume(store,'device',a,c,k);return{...d,privateKey:k.privateKey,a,seq:0};};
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
 assert.throws(()=>issue(b,'enroll',{...f.owner,uid:'different-owner'},pair()),denied);
 assert.throws(()=>f.open().attach(f.boot),denied);
 const k=pair(),c=issue(b,'device',f.host,k),next=consume(b,'device',f.host,c,k);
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
 const f=fixture(t);const {store,owner,directory}=f;
 const k=pair();
 assert.throws(()=>issue(store,'device',{...owner,uid:'replacement-owner'},k),denied);
 assert.throws(()=>issue(store,'device',{...owner,googleSubjectSha256:'0'.repeat(64)},k),denied);
 assert.throws(()=>issue(store,'enroll',owner,k),denied);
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
test('one-time enrollment challenge, exact self+Google digest+device proof and concurrent process CAS',async t=>{
 const directory=fs.mkdtempSync(path.join(os.tmpdir(),'timor-help-ledger-demo-'));fs.chmodSync(directory,0o700);
 const now=Date.now(),clock=()=>now,store=createDemoPrivateLedger({directory,initialize:true,clock});t.after(()=>{store.close();fs.rmSync(directory,{recursive:true,force:true});});
 const boot=store.start().result.boot,a={verified:true,uid:'synthetic-owner',role:'helper',authTime:Math.floor(now/1000),googleSubjectSha256:subject},k=pair(),c=issue(store,'enroll',a,k),x=proof('enroll',a,c,k.key,k.privateKey);
 assert.equal(JSON.stringify(store.snapshot().result).includes(c.nonce),false);
 assert.throws(()=>issue(store,'enroll',a,k),denied);
 for(const wrong of [{...a,uid:'same-email-replacement'},{...a,googleSubjectSha256:'0'.repeat(64)},{...a,authTime:a.authTime-1},{...a,verified:false}])assert.throws(()=>store.consumeChallenge(store.snapshot().revision,'enroll',wrong,x),denied);
 assert.throws(()=>store.consumeChallenge(store.snapshot().revision,'enroll',a,{...x,nonce:'0'.repeat(64)}),denied);
 assert.throws(()=>store.consumeChallenge(store.snapshot().revision,'enroll',a,proof('enroll',a,c,k.key,pair().privateKey)),denied);
 assert.throws(()=>store.consumeChallenge(store.snapshot().revision,'device',a,x),denied);
 const rev=store.snapshot().revision,file=path.resolve(__dirname,'../../functions/help-private-ledger-draft.cjs');
 const code=`const {createDemoPrivateLedger}=require(process.argv[1]);const [directory,boot,at,revision,actor,data]=JSON.parse(process.argv[2]);let s;try{s=createDemoPrivateLedger({directory,clock:()=>at});s.attach(boot);s.consumeChallenge(revision,'enroll',actor,data);process.stdout.write('WIN');}catch{process.stdout.write('DENY');}finally{s?.close();}`;
 const run=()=>new Promise((resolve,reject)=>{const proc=spawn(process.execPath,['-e',code,file,JSON.stringify([directory,boot,now,rev,a,x])],{stdio:['ignore','pipe','pipe']});let out='';proc.stdout.on('data',d=>out+=d);proc.on('error',reject);proc.on('exit',c=>c===0?resolve(out):reject(Error('worker failed')));});
 assert.deepEqual((await Promise.all([run(),run()])).sort(),['DENY','WIN']);assert.equal(store.snapshot().result.pin.ownerUid,a.uid);assert.deepEqual(store.snapshot().result.challenges,{});
 assert.throws(()=>store.consumeChallenge(store.snapshot().revision,'enroll',a,x),denied);
});
test('registration challenge consumed once, expiry and restart prevent replay',t=>{
 const f=fixture(t),k=pair(),c=issue(f.store,'device',f.host,k);
 assert.throws(()=>consume(f.store,'device',{...f.host,authTime:f.host.authTime-1},c,k),denied);
 const dev=consume(f.store,'device',f.host,c,k);assert.notEqual(dev.device,f.h.device);
 assert.throws(()=>consume(f.store,'device',f.host,c,k),denied);
 const c2=issue(f.store,'device',f.host,k);f.advance(30000);assert.throws(()=>consume(f.store,'device',f.host,c2,k),denied);assert.deepEqual(f.store.snapshot().result.challenges,{});
 const c3=issue(f.store,'device',f.host,k),b=f.open();b.start();assert.throws(()=>consume(b,'device',f.host,c3,k),denied);assert.deepEqual(b.snapshot().result.challenges,{});
});
test('previous schema is not silently reset or migrated',t=>{
 const directory=fs.mkdtempSync(path.join(os.tmpdir(),'timor-help-ledger-demo-'));fs.chmodSync(directory,0o700);t.after(()=>fs.rmSync(directory,{recursive:true,force:true}));
 const clock=()=>Math.floor(Date.now()/1000)*1000,store=createDemoPrivateLedger({directory,initialize:true,clock});store.start();store.close();
 const file=path.join(directory,'ledger.sqlite'),raw=new DatabaseSync(file),old=JSON.parse(raw.prepare('SELECT body FROM ledger WHERE id=1').get().body);
 old.v=2;const body=canonical(old),digest=createHash('sha256').update(body).digest('hex');
 raw.prepare('UPDATE ledger SET body=?,digest=? WHERE id=1').run(body,digest);raw.close();
 assert.throws(()=>createDemoPrivateLedger({directory,clock}),denied);
 assert.throws(()=>createDemoPrivateLedger({directory,initialize:true,clock}));
 const verify=new DatabaseSync(file);assert.equal(verify.prepare('SELECT body FROM ledger WHERE id=1').get().body,body);verify.close();
});
test('durable pair CAS rolls back first signed seq if second device proof fails; one receipt and restart denial',t=>{
 const f=fixture(t);f.send(f.o,'accept',f.p);f.send(f.h,'consent',f.p);
 const o=f.signed(f.o,'action',{...f.p,tile:'java',operation:'highlight'}),h=f.signed(f.h,'heartbeat',f.p);
 const before=f.store.snapshot().result,revision=f.rev();
 assert.throws(()=>f.store.pairHint(revision,f.scope,f.o.a,o,f.h.a,{...h,signature:'A'.repeat(86)}),denied);
 assert.deepEqual(f.store.snapshot().result,before);
 const receipt=f.store.pairHint(f.rev(),f.scope,f.o.a,o,f.h.a,h).result;
 assert.equal(receipt.host.action.sequence,1);assert.equal(receipt.host.action.expiresAt-receipt.host.action.at,1000);assert.equal(Object.hasOwn(receipt.owner,'action'),false);
 assert.throws(()=>f.store.pairHint(revision,f.scope,f.o.a,o,f.h.a,h),denied);
 f.advance(250);assert.throws(()=>f.store.pairHint(f.rev(),f.scope,f.o.a,o,f.h.a,h),denied);
 assert.equal(JSON.stringify(f.store.snapshot().result).includes('highlight'),false);
 const reboot=f.open();reboot.start();assert.throws(()=>reboot.pairHint(reboot.snapshot().revision,f.scope,f.o.a,o,f.h.a,h),denied);assert.equal(reboot.readCurrent(f.scope),null);
});
