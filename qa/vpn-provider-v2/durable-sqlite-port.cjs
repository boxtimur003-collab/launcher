'use strict';
/* global Buffer, module, require */
/* eslint @typescript-eslint/no-require-imports: "off" */
// Standalone Node CommonJS QA fixture; require is intentional.

// QA-only synthetic, local SQLite executable contract. No production adapter.
const {DatabaseSync}=require('node:sqlite');
const {createPublicKey}=require('node:crypto');
const fs=require('node:fs'),path=require('node:path');
const PRODUCTION_DURABLE_PROVIDER_PORT_ENABLED=false;
const fail=()=>{throw Error('Synthetic durable provider port unavailable');};
const id=x=>typeof x==='string'&&/^[a-f0-9]{32}$/.test(x);
const uid=x=>typeof x==='string'&&/^synthetic-[A-Za-z0-9_-]{1,100}$/.test(x);
const revision=x=>Number.isSafeInteger(x)&&x>=0&&x<Number.MAX_SAFE_INTEGER;
const object=x=>x&&typeof x==='object'&&!Array.isArray(x);
const encode=x=>JSON.stringify(x);
const decode=x=>JSON.parse(x);
const clone=x=>decode(encode(x));
const accountFields=['account','authority','policy','mirror','profileMetadata','providerApproval','providerReview','device','subjectDeleted'];
const globalFields=['ownerFence','ownerDeleted','control'];
function toDiskDevice(d){if(!object(d)||d.publicKey?.type!=='public'||d.publicKey.asymmetricKeyType!=='ec'||d.publicKey.asymmetricKeyDetails?.namedCurve!=='prime256v1')fail();const {publicKey,...rest}=d;return {...rest,publicDer:publicKey.export({type:'spki',format:'der'}).toString('base64')};}
function fromDiskDevice(d){const {publicDer,...rest}=d;return {...rest,publicKey:createPublicKey({key:Buffer.from(publicDer,'base64'),type:'spki',format:'der'})};}
function createProductionDurableProviderPort(){fail();}
function openSyntheticDurablePort({directory,subject,profileId,seed=null}){
 // Only explicit synthetic path under a newly prepared private fixture directory.
 // No endpoint, Firebase, user profile, or live authority access.
 if(!uid(subject)||!id(profileId)||typeof directory!=='string'||!path.isAbsolute(directory))fail();
 const st=fs.lstatSync(directory);if(!st.isDirectory()||st.isSymbolicLink()||(st.mode&0o077)!==0||fs.realpathSync(directory)!==directory)fail();
 const file=path.join(directory,'synthetic-vpn-contract.sqlite');
 if(fs.existsSync(file)){const f=fs.lstatSync(file);if(!f.isFile()||f.isSymbolicLink()||f.nlink!==1||(f.mode&0o077)!==0)fail();}else{const fd=fs.openSync(file,'wx',0o600);fs.closeSync(fd);}
 const db=new DatabaseSync(file);
 let closed=false;
 const run=(sql,...args)=>db.prepare(sql).run(...args),get=(sql,...args)=>db.prepare(sql).get(...args);
 function transaction(fn){
  if(closed)fail();
  db.exec('BEGIN IMMEDIATE');
  try{const x=fn();if(x&&typeof x.then==='function')fail();db.exec('COMMIT');return x;}catch(e){try{db.exec('ROLLBACK');}catch{/* preserve the original transaction failure */}throw e;}
 }
 try{
  db.exec('PRAGMA busy_timeout=5000; PRAGMA journal_mode=DELETE; PRAGMA synchronous=FULL; PRAGMA foreign_keys=ON; PRAGMA trusted_schema=OFF;');
  db.exec(`CREATE TABLE IF NOT EXISTS global_state(singleton INTEGER PRIMARY KEY CHECK(singleton=1), body TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS subjects(uid TEXT PRIMARY KEY, profile_id TEXT NOT NULL, body TEXT NOT NULL, version INTEGER NOT NULL CHECK(version>=0));
  CREATE TABLE IF NOT EXISTS grant_generations(uid TEXT NOT NULL, generation TEXT NOT NULL, revision INTEGER NOT NULL, PRIMARY KEY(uid,generation), UNIQUE(uid,revision), FOREIGN KEY(uid) REFERENCES subjects(uid));`);
  if(seed!==null)transaction(()=>{
   if(get('SELECT singleton FROM global_state WHERE singleton=1')||get('SELECT uid FROM subjects WHERE uid=?',subject)||seed.account?.uid!==subject||seed.device?.uid!==subject||seed.profileMetadata?.uid!==subject||seed.profileMetadata?.profileId!==profileId||seed.providerApproval!==null||seed.device.sequence!==0||!uid(seed.ownerFence?.uid))fail();
   const global=Object.fromEntries(globalFields.map(k=>[k,seed[k]])),local=Object.fromEntries(accountFields.map(k=>[k,seed[k]]));local.device=toDiskDevice(local.device);
   run('INSERT INTO global_state VALUES(1,?)',encode(global));run('INSERT INTO subjects VALUES(?,?,?,0)',subject,profileId,encode(local));
  });
 }catch(e){db.close();throw e;}
 function read(){
  const g=get('SELECT body FROM global_state WHERE singleton=1'),r=get('SELECT profile_id,body,version FROM subjects WHERE uid=?',subject);if(!g||!r||r.profile_id!==profileId||!revision(r.version))fail();
  const local=decode(r.body),global=decode(g.body),device=fromDiskDevice(local.device),meta=local.profileMetadata;
  if(local.account?.uid!==subject||device.uid!==subject||meta?.uid!==subject||meta.profileId!==profileId)fail();
  const snapshot={...global,...local,device,profile:{profileId:meta.profileId,profileRevision:meta.profileRevision,keyId:meta.keyId,tombstone:meta.tombstone}};
  return {version:r.version,local,snapshot};
 }
 function write(r){if(r.version>=Number.MAX_SAFE_INTEGER-1||run('UPDATE subjects SET body=?, version=version+1 WHERE uid=? AND version=?',encode(r.local),subject,r.version).changes!==1)fail();}
 function transact(who,which,plan){
  if(who!==subject||which!==profileId||typeof plan!=='function')fail();
  return transaction(()=>{
   const r=read(),prior=r.local.providerApproval,p=plan(r.snapshot),a=p?.approval;
   if(!p||p.consumeReview!==true||!a||a.v!==2||a.uid!==subject||a.profileId!==profileId||!id(a.grantGeneration)||!revision(a.grantRevision)||a.grantRevision!==(prior?.grantRevision??0)+1||typeof a.enabled!=='boolean'||(a.enabled&&r.local.providerReview===null))fail();
   // Historical uniqueness survives revoke and restart. DB unique constraints
   // reject even non-adjacent generation reuse, rolling back consumption/write.
   run('INSERT INTO grant_generations VALUES(?,?,?)',subject,a.grantGeneration,a.grantRevision);
   r.local.providerApproval=clone(a);r.local.providerReview=null;write(r);return clone(a);
  });
 }
 function cas(command,plan){
  if(command?.uid!==subject||command.profileId!==profileId||typeof plan!=='function')fail();
  return transaction(()=>{
   const r=read(),d=r.local.device;
   if(!revision(command.sequence)||command.sequence!==d.sequence+1||command.deviceKeyId!==d.deviceKeyId||command.generation!==d.generation||command.session!==d.session||command.authEpoch!==d.authEpoch||d.revoked!==false)fail();
   const body=plan(r.snapshot);if(!body||body.uid!==subject||body.sequence!==command.sequence||body.profileId!==profileId)fail();
   d.sequence=command.sequence;write(r);return body;
  });
 }
 // Exact read snapshot includes matching policy, approval and device sequence.
 function readCommitted(){return transaction(()=>read().snapshot);}
 // Explicit synthetic trusted-host fixture input only; scope limited to these
 // record slots. Never exposed as an approval, authority or profile writer API.
 function fixtureReplace(slot,value){
  if(!['providerReview','profileMetadata','subjectDeleted','authority','account','policy','mirror','deviceRevoked','control','ownerFence','ownerDeleted'].includes(slot))fail();
  return transaction(()=>{const r=read();if(globalFields.includes(slot)){const g=decode(get('SELECT body FROM global_state WHERE singleton=1').body);if(slot==='ownerDeleted'&&value!==true)fail();g[slot]=clone(value);run('UPDATE global_state SET body=? WHERE singleton=1',encode(g));}
   else{if(slot==='deviceRevoked'){if(value!==true)fail();r.local.device.revoked=true;}else{if(slot==='subjectDeleted'&&value!==true)fail();if(slot==='profileMetadata'){const old=r.local.profileMetadata;if(value?.uid!==subject||value?.profileId!==profileId||old.tombstone===true||!revision(value.profileRevision)||value.profileRevision!==old.profileRevision+1||typeof value.tombstone!=='boolean'||value.keyId!==old.keyId)fail();}r.local[slot]=clone(value);}write(r);}
  });
 }
 return Object.freeze({transact,cas,readCommitted,fixtureReplace,close(){if(!closed){closed=true;db.close();}}});
}
module.exports={PRODUCTION_DURABLE_PROVIDER_PORT_ENABLED,createProductionDurableProviderPort,openSyntheticDurablePort};
