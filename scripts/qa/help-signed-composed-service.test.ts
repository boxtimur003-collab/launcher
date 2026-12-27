import { test, before, after, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFileSync } from 'node:child_process';
import { createHash, generateKeyPairSync, sign } from 'node:crypto';
import { GuidanceClient, type GuidanceLease } from '../../src/renderer/social/helpGuidance';
import type { HelpScope } from '../../src/renderer/social/helpConsent';
const { createFixtureFirebasePublicSelf, CERT_URL, LOOKUP_URL, FIREBASE_PUBLIC_SELF_READY } = require('../../functions/help-firebase-public-self-draft.cjs');
const { createDemoPrivateLedger, PRIVATE_HELP_LEDGER_READY } = require('../../functions/help-private-ledger-draft.cjs');
const { createDemoPrivateWire, PRIVATE_HELP_WIRE_READY } = require('../../functions/help-private-wire-draft.cjs');
const { canonical } = require('../../functions/help-broker.cjs');
const PROJECT='demo-own-guidance-dual-self', AUTH_CONTEXT='127.0.0.1:9199';
const LOOKUP=LOOKUP_URL+'?key=fixture-public-api-key';
const wait=(ms:number)=>new Promise(r=>setTimeout(r,ms));
let rsa:Buffer, cert:string, priorEnv:string|undefined, counter=0;
before(()=>{
 // Exact private demo factory context only. No Firebase emulator or network
 // contacted, and unsigned emulator JWT is not accepted by this verifier.
 priorEnv=process.env.FIREBASE_AUTH_EMULATOR_HOST;process.env.FIREBASE_AUTH_EMULATOR_HOST=AUTH_CONTEXT;
 const d=fs.mkdtempSync(path.join(os.tmpdir(),'timor-signed-composition-cert-'));
 try{const key=path.join(d,'key'),pem=path.join(d,'cert');execFileSync('openssl',['req','-x509','-newkey','rsa:2048','-sha256','-nodes','-days','1','-subj','/CN=synthetic-composed-help','-keyout',key,'-out',pem],{stdio:'ignore'});rsa=fs.readFileSync(key);cert=fs.readFileSync(pem,'utf8');}
 finally{fs.rmSync(d,{recursive:true,force:true});}
});
after(()=>{if(priorEnv===undefined)delete process.env.FIREBASE_AUTH_EMULATOR_HOST;else process.env.FIREBASE_AUTH_EMULATOR_HOST=priorEnv;rsa?.fill(0);});
type Identity={uid:string;email:string;subject:string;authTime:number;token:string};
function identity(uid:string):Identity{
 const email=uid+'@example.invalid',subject='synthetic-google-'+uid,authTime=Math.floor(Date.now()/1000)-1;
 const claims={sub:uid,user_id:uid,aud:PROJECT,iss:'https://securetoken.google.com/'+PROJECT,email,email_verified:true,auth_time:authTime,iat:authTime,exp:authTime+3600,firebase:{sign_in_provider:'google.com',identities:{'google.com':[subject]}}};
 const h=Buffer.from(JSON.stringify({alg:'RS256',kid:'synthetic-cert',typ:'JWT'})).toString('base64url'),p=Buffer.from(JSON.stringify(claims)).toString('base64url');
 const token=h+'.'+p+'.'+sign('RSA-SHA256',Buffer.from(h+'.'+p),rsa).toString('base64url');return {uid,email,subject,authTime,token};
}
function response(url:string,body:unknown,status=200){
 const r=new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json','Cache-Control':'public, max-age=120'}});
 Object.defineProperty(r,'url',{value:url});Object.defineProperty(r,'redirected',{value:false});return r;
}
type Current={localId:string;email:string;emailVerified:boolean;disabled:boolean;validSince:string;customAttributes:string;providerUserInfo:{providerId:string;rawId:string}[]};
function current(who:Identity):Current{return {localId:who.uid,email:who.email,emailVerified:true,disabled:false,validSince:String(who.authTime),customAttributes:'{}',providerUserInfo:[{providerId:'google.com',rawId:who.subject}]};}
type Envelope={protocol:string;data:{action:string;op?:string;device?:string;generation?:string;seq?:number}};
function localAuth(who:Identity){
 let state:{uid:string;epoch:string}|null={uid:who.uid,epoch:'synthetic-'+who.uid};const listeners=new Set<()=>void>(),controller=new AbortController();
 const lease:GuidanceLease={current:()=>state,subscribe:cb=>{listeners.add(cb);return()=>listeners.delete(cb);}};
 return {lease,signal:controller.signal,replace(){state=null;controller.abort();for(const cb of listeners)cb();}};
}
async function fixture(t:TestContext){
 assert.equal(FIREBASE_PUBLIC_SELF_READY,false);assert.equal(PRIVATE_HELP_LEDGER_READY,false);assert.equal(PRIVATE_HELP_WIRE_READY,false);
 const suffix=++counter,owner=identity('wire-owner-'+suffix),host=identity('wire-host-'+suffix),digest=createHash('sha256').update(owner.subject).digest('hex');
 const records=new Map<string,Current|null>([[owner.uid,current(owner)],[host.uid,current(host)]]),markers=new Map([[owner.uid,{firestore:false,rtdb:false}],[host.uid,{firestore:false,rtdb:false}]]);
 let accepted=true,certRequests=0,selfRequests=0,lookupHook:((who:Identity)=>void)|null=null;
 function subjectOf(token:string){assert.ok([owner.token,host.token].includes(token));return token===owner.token?owner:host;}
 // Fake official HTTPS transport; no file/localhost/external request.
 const fetchImpl=async(url:string,init:RequestInit)=>{
  assert.equal(init.redirect,'error');assert.equal(init.credentials,'omit');assert.equal(init.cache,'no-store');
  if(url===CERT_URL){certRequests++;assert.equal(init.method,'GET');assert.equal(init.body,undefined);return response(url,{'synthetic-cert':cert});}
  assert.equal(url,LOOKUP);assert.equal(init.method,'POST');selfRequests++;
  const b=JSON.parse(init.body as string);assert.deepEqual(Object.keys(b),['idToken']);const who=subjectOf(b.idToken);lookupHook?.(who);const record=records.get(who.uid);
  return record?response(url,{users:[record]}):response(url,{error:{message:'USER_NOT_FOUND'}},400);
 };
 const verify=createFixtureFirebasePublicSelf({project:PROJECT,ownerPin:{uid:owner.uid,googleSubjectSha256:digest},fetchImpl,
   readSelfMarkers:async({uid,token}:{uid:string;token:string})=>{assert.equal(subjectOf(token).uid,uid);return markers.get(uid);},
   readSelfFriendship:async({uid,scope,token}:{uid:string;scope:HelpScope;token:string})=>{assert.equal(subjectOf(token).uid,uid);assert.equal(scope.helperUid,owner.uid);assert.equal(scope.hostUid,host.uid);return {accepted,gateOpen:true};}});
 const directory=fs.mkdtempSync(path.join(os.tmpdir(),'timor-help-ledger-demo-'));fs.chmodSync(directory,0o700);
 const stores:any[]=[];
 const open=(initialize=false)=>{const s=createDemoPrivateLedger({directory,initialize});stores.push(s);return s;};
 const store=open(true);store.start();
 const clients:GuidanceClient[]=[];t.after(()=>{for(const c of clients)c.close();for(const s of stores)s.close();fs.rmSync(directory,{recursive:true,force:true});});
 const prospective={request:'prospective',generation:'prospective',hostUid:host.uid,helperUid:owner.uid,hostDevice:'prospective-host',helperDevice:'prospective-helper',target:'launcher-window'};
 // Explicit synthetic owner eligibility; RSA verification and current self
 // proof each precede the real P256 challenge issue/consume. No email guess.
 const actor=async()=>{const p=await verify(owner.token,prospective);return {verified:true,uid:p.uid,role:p.role,authTime:p.authTime,googleSubjectSha256:digest};};
 const k=generateKeyPairSync('ec',{namedCurve:'prime256v1'}),key=k.publicKey.export({format:'jwk'}),a=await actor(),c=store.issueChallenge(store.snapshot().revision,'enroll',a,key).result;
 const sig=sign('sha256',Buffer.from(canonical(['timor-help-private-enrollment/v1',a.uid,a.authTime,digest,c.challenge,c.nonce,key])),{key:k.privateKey,dsaEncoding:'ieee-p1363'}).toString('base64url');
 store.consumeChallenge(store.snapshot().revision,'enroll',await actor(),{challenge:c.challenge,nonce:c.nonce,signature:sig});
 const makeWire=(s:typeof store)=>createDemoPrivateWire({project:PROJECT,store:s,verifySelf:verify,syntheticHostUid:host.uid});
 const wire=makeWire(store),captures=new Map<string,Envelope>();
 async function addClient(w:typeof wire,who:Identity){
  const local=localAuth(who),rpc=(data:object)=>{const e=data as Envelope;if(e.data?.op==='action'||e.data?.op==='request'||e.data?.op==='heartbeat')captures.set(who.uid+':'+e.data.op,structuredClone(e));return w.call(who.token,data,local.signal);};
  const client=await GuidanceClient.connectPrivateLedger(local.lease,rpc);clients.push(client);return {client,local};
 }
 const h=await addClient(wire,host),o=await addClient(wire,owner);
 async function until(fn:()=>boolean){for(let i=0;i<200;i++){if(fn())return;await wait(5);}throw Error('fixture wait');}
 async function activate(w=wire,hostClient=h.client,ownerClient=o.client){
  await ownerClient.poll();const request=hostClient.request(owner.uid);await until(()=>w.waitingSetup()==='request');await Promise.all([request,ownerClient.poll()]);
  const scope=hostClient.view().snapshot!.scope;assert.equal(hostClient.view().local,'waiting');
  const accept=ownerClient.accept(scope);await until(()=>w.waitingSetup()==='accept');await Promise.all([accept,hostClient.poll()]);assert.equal(hostClient.view().local,'waiting');assert.equal(hostClient.view().snapshot?.phase,'helper-accepted');
  await assert.rejects(ownerClient.hint(scope,'java','highlight'));
  const consent=hostClient.consent(scope);await until(()=>w.waitingSetup()==='consent');await Promise.all([consent,ownerClient.poll()]);assert.equal(hostClient.view().local,'active');
  await hostClient.poll();await ownerClient.poll();assert.ok(ownerClient.view().remoteSurface);return scope;
 }
 async function hint(scope:HelpScope,hostClient=h.client,ownerClient=o.client,w=wire){
  const offered=ownerClient.hint(scope,'java','highlight');await until(()=>w.waitingHint());await Promise.all([offered,hostClient.poll()]);assert.equal(hostClient.view().surface.marker,'java');
  await hostClient.poll();await ownerClient.poll();assert.equal(ownerClient.view().remoteSurface?.marker,'java');
 }
 return {owner,host,store,wire,h,o,records,markers,verify,open,makeWire,addClient,activate,hint,until,captures,counts:()=>({certRequests,selfRequests}),setAccepted:(v:boolean)=>{accepted=v;},setLookupHook:(f:(who:Identity)=>void)=>{lookupHook=f;}};
}
test('composed signed X509 self authority, independent GuidanceClients, durable one-use hint and STOP clears both surfaces',async t=>{
 const f=await fixture(t),s=await f.activate();assert.notEqual(f.h.client.view().identity.device,f.o.client.view().identity.device);
 await f.hint(s);const saved=f.captures.get(f.owner.uid+':action')!;assert.equal(f.store.snapshot().result.session.actionSeq,1);
 await wait(250);await assert.rejects(f.wire.call(f.owner.token,saved));assert.equal(f.store.snapshot().result.session.actionSeq,1);
 assert.equal(f.wire.waitingHint(),false);
 const json=JSON.stringify(f.store.snapshot().result);assert.equal(json.includes(f.owner.token),false);assert.equal(json.includes(f.host.token),false);
 f.h.client.stop();assert.equal(f.h.client.view().surface.marker,null);assert.equal(f.h.client.view().snapshot,null);
 await f.until(()=>f.store.readCurrent(s)===null);await f.o.client.poll();assert.equal(f.o.client.view().remoteSurface,null);assert.equal(f.o.client.view().snapshot,null);
 assert.equal(f.counts().certRequests,1);assert.ok(f.counts().selfRequests>20);
});
test('synthetic current owner revocation denies signed hint and existing requester surface expires without peer heartbeat',async t=>{
 const f=await fixture(t),s=await f.activate();await f.hint(s);
 const record=f.records.get(f.owner.uid)!;f.records.set(f.owner.uid,{...record,validSince:String(f.owner.authTime+1)});
 // Public RSA certificate still accepts old signature but fresh self proof denies.
 await assert.rejects(f.o.client.hint(s,'minecraft','highlight'));assert.equal(f.o.client.view().remoteSurface,null);assert.equal(f.wire.waitingHint(),false);
 assert.equal(f.store.snapshot().result.session.actionSeq,1);
 // No arbitrary peer lookup and no instant remote notification: existing
 // visual state cannot outlive the 5s old peer heartbeat/local latch.
 for(let i=0;i<4;i++){await wait(1000);await f.h.client.poll();}
 await wait(1100);assert.equal(f.h.client.view().surface.marker,null);assert.equal(f.h.client.view().snapshot,null);assert.equal(f.store.readCurrent(s),null);
 await f.h.client.poll();assert.equal(f.h.client.view().local,'ended');
});
test('actual client account replacement aborts in-flight offer; no later marker and both terminal',async t=>{
 const f=await fixture(t),s=await f.activate();
 const offered=f.o.client.hint(s,'java','highlight');void offered.catch(()=>undefined);await f.until(()=>f.wire.waitingHint());
 f.o.local.replace();assert.equal(f.o.client.view().remoteSurface,null);await assert.rejects(offered);
 await f.until(()=>f.store.readCurrent(s)===null);await f.h.client.poll();assert.equal(f.h.client.view().surface.marker,null);assert.equal(f.h.client.view().snapshot,null);
});
test('restart retires consent and old devices; revoked self cannot register; fresh clients require new consent/generation',async t=>{
 const f=await fixture(t),s=await f.activate();await f.hint(s);
 const oldHeartbeat=f.captures.get(f.host.uid+':heartbeat')!,oldPin=f.store.snapshot().result.pin,oldHost=f.h.client.view().identity.device;
 const reboot=f.open();reboot.start();const newWire=f.makeWire(reboot);assert.deepEqual(reboot.snapshot().result.pin,oldPin);assert.equal(reboot.readCurrent(s),null);assert.deepEqual(reboot.snapshot().result.devices,{});
 await assert.rejects(f.h.client.poll());await assert.rejects(f.o.client.poll());assert.equal(f.h.client.view().surface.marker,null);assert.equal(f.o.client.view().remoteSurface,null);
 await assert.rejects(newWire.call(f.host.token,oldHeartbeat));
 const r=f.records.get(f.owner.uid)!;f.records.set(f.owner.uid,{...r,customAttributes:'{"timorWorker":true}'});
 await assert.rejects(f.addClient(newWire,f.owner));assert.deepEqual(reboot.snapshot().result.devices,{});
 f.records.set(f.owner.uid,r);
 const h=await f.addClient(newWire,f.host),o=await f.addClient(newWire,f.owner);assert.notEqual(h.client.view().identity.device,oldHost);assert.equal(h.client.view().snapshot,null);
 const next=await f.activate(newWire,h.client,o.client);assert.notEqual(next.generation,s.generation);assert.notEqual(next.request,s.request);
 h.client.stop();await f.until(()=>reboot.readCurrent(next)===null);
});
test('synthetic current owner revocation after SQLite paired commit suppresses both receipts',async t=>{
 const f=await fixture(t),s=await f.activate();let revoked=false;
 f.setLookupHook(who=>{
  if(!revoked&&who.uid===f.owner.uid&&f.store.snapshot().result.session?.actionSeq===1){
   revoked=true;const r=f.records.get(who.uid)!;f.records.set(who.uid,{...r,validSince:String(who.authTime+1)});
  }
 });
 const hint=f.o.client.hint(s,'java','highlight');void hint.catch(()=>undefined);await f.until(()=>f.wire.waitingHint());
 const result=await Promise.allSettled([hint,f.h.client.poll()]);assert.equal(revoked,true);assert.ok(result.every(v=>v.status==='rejected'));
 await f.until(()=>f.store.readCurrent(s)===null);assert.equal(f.h.client.view().surface.marker,null);assert.equal(f.o.client.view().remoteSurface,null);assert.equal(f.wire.waitingHint(),false);
});
