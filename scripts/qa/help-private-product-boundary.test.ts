import { test, before, after, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { createHash, generateKeyPairSync, sign } from 'node:crypto';
import type { Auth, IdTokenResult } from 'firebase/auth';
import type { HelpScope } from '../../src/renderer/social/helpConsent';
import { createPrivateOwnGuidanceBoundaryFixture, createPrivateOwnGuidanceBoundary, ENABLE_PRIVATE_OWN_GUIDANCE_BOUNDARY } from '../../src/renderer/social/helpPrivateGuidanceBoundaryDraft';
const {createDemoPrivateLedger}=require('../../functions/help-private-ledger-draft.cjs');
const {createDemoPrivateWire}=require('../../functions/help-private-wire-draft.cjs');
const {canonical}=require('../../functions/help-broker.cjs');
const URL='https://private-guidance-transport.example.invalid/fixture/v1';
let priorEnv:string|undefined,counter=0;
before(()=>{priorEnv=process.env.FIREBASE_AUTH_EMULATOR_HOST;process.env.FIREBASE_AUTH_EMULATOR_HOST='127.0.0.1:9199';});
after(()=>{if(priorEnv===undefined)delete process.env.FIREBASE_AUTH_EMULATOR_HOST;else process.env.FIREBASE_AUTH_EMULATOR_HOST=priorEnv;});
const wait=(ms:number)=>new Promise(r=>setTimeout(r,ms));
function account(uid:string){
 const email=uid+'@example.invalid', authTime=Math.floor(Date.now()/1000)-1, subject='synthetic-google-'+uid, token='synthetic.'+uid+'.signature';
 const claims:Record<string,unknown>={sub:uid,user_id:uid,aud:'launcher-timor',iss:'https://securetoken.google.com/launcher-timor',email,email_verified:true,auth_time:authTime,iat:authTime,exp:authTime+3600,firebase:{sign_in_provider:'google.com',identities:{'google.com':[subject]}}};
 let ready:Promise<unknown>=Promise.resolve(),tokenCalls=0,provider='google.com';
 const user={uid,email,emailVerified:true,providerData:[{providerId:'google.com',uid:subject,email,displayName:null,phoneNumber:null,photoURL:null}],
  async getIdTokenResult(forceRefresh?:boolean):Promise<IdTokenResult>{
   assert.equal(forceRefresh,false);tokenCalls++;await ready;
   return {token,claims,signInProvider:provider,signInSecondFactor:null,authTime:new Date(authTime*1000).toISOString(),issuedAtTime:new Date(authTime*1000).toISOString(),expirationTime:new Date((authTime+3600)*1000).toISOString()};
  }};
 let current:typeof user|null=user;const listeners=new Set<()=>void>();
 const port={current:()=>current,subscribe(change:()=>void,_error:()=>void){listeners.add(change);return()=>{listeners.delete(change);};}};
 return {uid,email,authTime,subject,token,user,port,claims,tokenCalls:()=>tokenCalls,ready:(p:Promise<unknown>)=>{ready=p;},provider:(p:string)=>{provider=p;},replace(next:typeof user|null=null){current=next;for(const cb of listeners)cb();}};
}
function response(body:unknown,status=200){
 const r=new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json'}});
 Object.defineProperty(r,'url',{value:URL});Object.defineProperty(r,'redirected',{value:false});return r;
}
async function fixture(t:TestContext){
 const suffix=++counter,owner=account('wire-owner-'+suffix),host=account('wire-host-'+suffix),digest=createHash('sha256').update(owner.subject).digest('hex');
 const directory=fs.mkdtempSync(path.join(os.tmpdir(),'timor-help-ledger-demo-'));fs.chmodSync(directory,0o700);
 const store=createDemoPrivateLedger({directory,initialize:true});store.start();
 // Synthetic enrollment of known owner only; this fixture tests product
 // auth-boundary integration, not real provider or initial owner eligibility.
 const a={verified:true,uid:owner.uid,role:'helper',authTime:owner.authTime,googleSubjectSha256:digest};
 const k=generateKeyPairSync('ec',{namedCurve:'prime256v1'}),key=k.publicKey.export({format:'jwk'}),c=store.issueChallenge(store.snapshot().revision,'enroll',a,key).result;
 const sig=sign('sha256',Buffer.from(canonical(['timor-help-private-enrollment/v1',a.uid,a.authTime,digest,c.challenge,c.nonce,key])),{key:k.privateKey,dsaEncoding:'ieee-p1363'}).toString('base64url');
 store.consumeChallenge(store.snapshot().revision,'enroll',a,{challenge:c.challenge,nonce:c.nonce,signature:sig});
 let calls=0,legacyReply=false;
 const wire=createDemoPrivateWire({project:'demo-own-guidance-dual-self',store,syntheticHostUid:host.uid,
   verifySelf:async(token:string,scope:HelpScope,signal:AbortSignal)=>{
    const who=token===owner.token?owner:token===host.token?host:null;
    if(!who||signal.aborted||who.port.current()!==who.user||scope.helperUid!==owner.uid||scope.hostUid!==host.uid)throw Error('synthetic self unavailable');
    return {uid:who.uid,role:who===owner?'helper':'host',authTime:who.authTime,exp:who.authTime+3600,verified:true};
   }});
 const fetchImpl=async(input:RequestInfo|URL,init?:RequestInit)=>{
  calls++;assert.equal(input,URL);assert.equal(init?.method,'POST');assert.equal(init?.redirect,'error');assert.equal(init?.credentials,'omit');assert.equal(init?.cache,'no-store');
  const bearer=(init?.headers as Record<string,string>).Authorization;assert.ok([owner.token,host.token].includes(bearer.slice(7)));
  const e=JSON.parse(init?.body as string);assert.equal(e.protocol,'private-ledger-v1');
  try{const result=await wire.call(bearer.slice(7),e,init?.signal);return response(legacyReply?{result}:{protocol:'private-ledger-v1',result});}catch{return response({error:'unavailable'},403);}
 };
 const hb=createPrivateOwnGuidanceBoundaryFixture(host.port,fetchImpl),ob=createPrivateOwnGuidanceBoundaryFixture(owner.port,fetchImpl);
 t.after(()=>{hb.stopBeforeAuthChange();ob.stopBeforeAuthChange();store.close();fs.rmSync(directory,{recursive:true,force:true});});
 async function until(fn:()=>boolean){for(let i=0;i<200;i++){if(fn())return;await wait(5);}throw Error('fixture wait');}
 async function activate(){
  const h=await hb.connect(host.uid),o=await ob.connect(owner.uid);assert.ok(h&&o);
  await o.poll();const request=h.request(owner.uid);await until(()=>wire.waitingSetup()==='request');await Promise.all([request,o.poll()]);
  const scope=h.view().snapshot!.scope;assert.equal(h.view().local,'waiting');
  const accept=o.accept(scope);await until(()=>wire.waitingSetup()==='accept');await Promise.all([accept,h.poll()]);assert.equal(h.view().local,'waiting');
  await assert.rejects(o.hint(scope,'java','highlight'));
  const consent=h.consent(scope);await until(()=>wire.waitingSetup()==='consent');await Promise.all([consent,o.poll()]);assert.equal(h.view().local,'active');
  await h.poll();await o.poll();assert.ok(o.view().remoteSurface);return{h,o,scope};
 }
 return {owner,host,store,wire,hb,ob,until,activate,calls:()=>calls,legacy:()=>{legacyReply=true;}};
}
test('production boundary remains hard-off before reading Auth; no mounted private connector',()=>{
 const auth=new Proxy({}, {get(){throw Error('do not read auth');}}) as Auth;assert.equal(ENABLE_PRIVATE_OWN_GUIDANCE_BOUNDARY,false);assert.equal(createPrivateOwnGuidanceBoundary(auth),null);
});
test('actual two private product boundary clients, separate consent, signed marker and STOP clears both surfaces',async t=>{
 const f=await fixture(t),{h,o,scope}=await f.activate();assert.equal(f.hb.active(),h);assert.equal(f.ob.active(),o);
 const hint=o.hint(scope,'java','highlight');await f.until(()=>f.wire.waitingHint());await Promise.all([hint,h.poll()]);assert.equal(h.view().surface.marker,'java');
 await h.poll();await o.poll();assert.equal(o.view().remoteSurface?.marker,'java');
 h.stop();assert.equal(h.view().surface.marker,null);assert.equal(h.view().snapshot,null);
 await f.until(()=>f.store.readCurrent(scope)===null);await o.poll();assert.equal(o.view().remoteSurface,null);assert.equal(o.view().snapshot,null);
 f.hb.stopBeforeAuthChange();assert.equal(f.hb.active(),null);assert.equal(h.view().identity.verified,false);
});
test('account replacement synchronously closes private client and aborts in-flight offer; no marker',async t=>{
 const f=await fixture(t),{h,o,scope}=await f.activate(),hint=o.hint(scope,'java','highlight');void hint.catch(()=>undefined);await f.until(()=>f.wire.waitingHint());
 f.owner.replace();assert.equal(o.view().identity.verified,false);assert.equal(o.view().remoteSurface,null);assert.equal(f.ob.active(),null);
 await assert.rejects(hint);await f.until(()=>f.store.readCurrent(scope)===null);await h.poll();assert.equal(h.view().surface.marker,null);assert.equal(h.view().snapshot,null);
});
test('auth replacement and explicit stop while SDK token pending deny late token, no request',async t=>{
 const f=await fixture(t);let release!:()=>void;f.host.ready(new Promise<void>(r=>release=r));
 const pending=f.hb.connect(f.host.uid);await f.until(()=>f.host.tokenCalls()===1);f.host.replace();release();
 assert.equal(await pending,null);assert.equal(f.calls(),0);assert.equal(f.hb.active(),null);
 const g=await fixture(t);let complete!:()=>void;g.host.ready(new Promise<void>(r=>complete=r));
 const stopped=g.hb.connect(g.host.uid);await g.until(()=>g.host.tokenCalls()===1);g.hb.stopBeforeAuthChange();complete();
 assert.equal(await stopped,null);assert.equal(g.calls(),0);assert.equal(g.hb.active(),null);
});
test('wrong account/worker/default/unknown provider/stale claims deny before private transport; no legacy fallback',async t=>{
 const f=await fixture(t);assert.equal(await f.hb.connect('different-uid'),null);assert.equal(f.host.tokenCalls(),0);
 f.host.claims.timorWorker=true;assert.equal(await f.hb.connect(f.host.uid),null);assert.equal(f.calls(),0);
 f.host.claims.timorWorker='unknown';assert.equal(await f.hb.connect(f.host.uid),null);assert.equal(f.calls(),0);
 delete f.host.claims.timorWorker;f.host.provider('custom');assert.equal(await f.hb.connect(f.host.uid),null);assert.equal(f.calls(),0);
 f.host.provider('google.com');f.host.claims.auth_time=f.host.authTime-901;assert.equal(await f.hb.connect(f.host.uid),null);assert.equal(f.calls(),0);
 f.host.claims.auth_time=f.host.authTime;f.legacy();assert.equal(await f.hb.connect(f.host.uid),null);assert.equal(f.calls(),1);assert.equal(f.hb.active(),null);
});
test('superseded pending connect cannot replace newer private account lease',async t=>{
 const f=await fixture(t);let release!:()=>void;f.host.ready(new Promise<void>(r=>release=r));
 const old=f.hb.connect(f.host.uid);await f.until(()=>f.host.tokenCalls()===1);
 f.host.ready(Promise.resolve());const newer=await f.hb.connect(f.host.uid);assert.ok(newer);assert.equal(f.hb.active(),newer);
 release();assert.equal(await old,null);assert.equal(f.hb.active(),newer);assert.equal(f.calls(),2);
});
