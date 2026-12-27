'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {execFileSync}=require('node:child_process');
const {sign,generateKeyPairSync,createHash}=require('node:crypto');
const {FIREBASE_PUBLIC_SELF_READY,PROJECT,CERT_URL,LOOKUP_URL,createFixtureFirebasePublicSelf,createProductionFirebasePublicSelf}=require('../../functions/help-firebase-public-self-draft.cjs');
const deny=/Firebase self proof unavailable/;
const OWNER='wire-owner-1',HOST='wire-host-1',SUBJECT='synthetic-google-subject',digest=createHash('sha256').update(SUBJECT).digest('hex');
const scope={request:'synthetic-request',generation:'synthetic-generation',hostUid:HOST,hostDevice:'host-device',helperUid:OWNER,helperDevice:'helper-device',target:'launcher-window'};
const ownerPin={uid:OWNER,googleSubjectSha256:digest};
let keys;
test.before(()=>{
 const d=fs.mkdtempSync(path.join(os.tmpdir(),'timor-public-cert-demo-'));
 try{keys=['old','new'].map(id=>{const key=path.join(d,id+'.key'),cert=path.join(d,id+'.pem');execFileSync('openssl',['req','-x509','-newkey','rsa:2048','-sha256','-nodes','-days','1','-subj','/CN=synthetic-fixture-'+id,'-keyout',key,'-out',cert],{stdio:'ignore'});return {id,key:fs.readFileSync(key),pem:fs.readFileSync(cert,'utf8')};});}
 finally{fs.rmSync(d,{recursive:true,force:true});}
});
const b64=x=>Buffer.from(x).toString('base64url');
function jwt(key,claims,header={alg:'RS256',kid:key.id,typ:'JWT'},rawPayload=null){
 const h=b64(typeof header==='string'?header:JSON.stringify(header)),p=b64(rawPayload??JSON.stringify(claims)),sig=sign('RSA-SHA256',Buffer.from(h+'.'+p),key.key).toString('base64url');
 return h+'.'+p+'.'+sig;
}
const response=(url,body,options={})=>{const r=new Response(typeof body==='string'?body:JSON.stringify(body),{status:options.status??200,headers:{'Content-Type':'application/json','Cache-Control':'public, max-age=120',...options.headers}});Object.defineProperty(r,'url',{value:options.url??url});Object.defineProperty(r,'redirected',{value:!!options.redirected});return r;};
function fixture(project=PROJECT){
 let now=Date.now(),certs={old:keys[0].pem},options={},lookupOptions={},lookupTransform=u=>u,certCalls=0,lookupCalls=0,markers={firestore:false,rtdb:false},friendship={accepted:true,gateOpen:true};
 const claims=(who=OWNER)=>{const sec=Math.floor(now/1000),subject=who===OWNER?SUBJECT:'synthetic-host-google';return{sub:who,user_id:who,aud:project,iss:'https://securetoken.google.com/'+project,auth_time:sec-1,iat:sec-1,exp:sec+3599,email:who+'@example.invalid',email_verified:true,firebase:{sign_in_provider:'google.com',identities:{'google.com':[subject]}}};};
 const fetchImpl=async(url,init)=>{
  assert.equal(init.redirect,'error');assert.equal(init.credentials,'omit');assert.equal(init.cache,'no-store');assert.equal(init.signal instanceof AbortSignal,true);
  if(url===CERT_URL){certCalls++;assert.equal(init.method,'GET');assert.equal(init.body,undefined);return response(url,certs,options);}
  assert.equal(url,LOOKUP_URL+'?key=fixture-public-api-key');lookupCalls++;assert.equal(init.method,'POST');
  const body=JSON.parse(init.body);assert.deepEqual(Object.keys(body),['idToken']);const t=JSON.parse(Buffer.from(body.idToken.split('.')[1],'base64url'));
  // Fake transport models current self response only, not a real Firebase promise.
  const u={localId:t.sub,email:t.email,emailVerified:true,disabled:false,validSince:String(t.auth_time),customAttributes:'{}',providerUserInfo:[{providerId:'google.com',rawId:t.firebase.identities['google.com'][0]}]};
  return response(url,{users:[lookupTransform(u)]},lookupOptions);
 };
 const make=()=>createFixtureFirebasePublicSelf({project,fetchImpl,clock:()=>now,ownerPin,readSelfMarkers:async x=>{assert.equal(typeof x.token,'string');return markers;},readSelfFriendship:async x=>{assert.equal(typeof x.token,'string');assert.equal(x.scope.helperUid,OWNER);return friendship;}});
 return {verify:make(),claims,make,advance:ms=>{now+=ms;},setCerts:c=>{certs=c;},certOptions:o=>{options=o;},lookupOptions:o=>{lookupOptions=o;},lookupTransform:f=>{lookupTransform=f;},counts:()=>({certCalls,lookupCalls}),markers:m=>{markers=m;},friendship:f=>{friendship=f;}};
}
test('real RSA/X509 signature, exact project claims, one public cache but current self on every verification',async()=>{
 const f=fixture(),t=jwt(keys[0],f.claims());
 assert.equal(PROJECT,'launcher-timor');assert.equal(FIREBASE_PUBLIC_SELF_READY,false);assert.throws(createProductionFirebasePublicSelf,deny);
 const a=await f.verify(t,scope);assert.equal(a.uid,OWNER);assert.equal(a.role,'helper');assert.equal(a.verified,true);
 const h=await f.verify(jwt(keys[0],f.claims(HOST)),scope);assert.equal(h.role,'host');assert.deepEqual(f.counts(),{certCalls:1,lookupCalls:2});
});
test('unsigned emulator token, wrong issuer/audience/alg/key, malformed duplicate/SSRF header and claims deny before lookup',async()=>{
 const f=fixture(),c=f.claims(),bad=[
  b64('{"alg":"none","kid":"old"}')+'.'+b64(JSON.stringify(c))+'.',
  jwt(keys[0],{...c,aud:'wrong-project'}),jwt(keys[0],{...c,iss:'https://securetoken.google.com/wrong-project'}),
  jwt(keys[0],{...c,aud:[PROJECT]}),jwt(keys[0],{...c,sub:'',uid:OWNER}),
  jwt(keys[0],{...c,user_id:HOST}),jwt(keys[0],{...c,timorWorker:true}),
  jwt(keys[0],{...c,firebase:{...c.firebase,tenant:'unexpected'}}),
  jwt(keys[0],c,{alg:'HS256',kid:'old'}),jwt(keys[0],c,{alg:'RS256',kid:'old',jku:'https://attacker.invalid/keys'}),
  jwt(keys[0],c,{alg:'RS256',kid:'https://attacker.invalid/keys'}),
  jwt(keys[0],c,'{"alg":"none","alg":"RS256","kid":"old"}'),
  jwt(keys[0],c,'{"alg":"RS256","kid":"old","\\u006bid":"old"}'),
  jwt(keys[0],c,undefined,JSON.stringify(c).slice(0,-1)+',"aud":"'+PROJECT+'"}'),
  jwt(keys[1],c,{alg:'RS256',kid:'old'}),jwt(keys[0],{...c,auth_time:c.iat+1}),jwt(keys[0],{...c,iat:c.iat+10}),
  jwt(keys[0],{...c,exp:c.iat}),jwt(keys[0],{...c,auth_time:c.iat-20,iat:c.iat-20,exp:c.iat-1}),jwt(keys[0],{...c,nbf:c.iat+100}),jwt(keys[0],{...c,auth_time:c.auth_time-900}),jwt(keys[0],{...c,exp:c.iat+3601})
 ];
 for(const t of bad)await assert.rejects(f.verify(t,scope),deny);
 assert.equal(f.counts().lookupCalls,0);assert.ok(f.counts().certCalls<=1);
 assert.throws(()=>createFixtureFirebasePublicSelf({project:'attacker',fetchImpl:()=>{},ownerPin}),deny);
});
test('unknown-key refresh throttle, actual key rotation removes old key, expiry no stale fallback',async()=>{
 const f=fixture(),old=jwt(keys[0],f.claims());await f.verify(old,scope);
 const unknown=jwt(keys[1],f.claims());await assert.rejects(f.verify(unknown,scope),deny);assert.equal(f.counts().certCalls,1);
 f.advance(10000);f.setCerts({new:keys[1].pem});await f.verify(unknown,scope);assert.equal(f.counts().certCalls,2);
 await assert.rejects(f.verify(old,scope),deny);assert.equal(f.counts().certCalls,2);
 f.advance(120001);f.certOptions({status:503});await assert.rejects(f.verify(jwt(keys[1],f.claims()),scope),deny);assert.equal(f.counts().certCalls,3);
 f.certOptions({});await assert.rejects(f.verify(jwt(keys[1],f.claims()),scope),deny);assert.equal(f.counts().certCalls,3);
});
test('cert TLS endpoint redirect/URL mismatch, response sizes, duplicate keys, cache headers, invalid key material deny',async()=>{
 for(const bad of [{redirected:true},{url:'https://attacker.invalid/'},{headers:{'content-length':'65537'}},{headers:{'cache-control':'max-age=2, max-age=3'}},{headers:{'cache-control':'max-age=1','age':'1'}}]){
  const f=fixture();f.certOptions(bad);await assert.rejects(f.verify(jwt(keys[0],f.claims()),scope),deny);assert.equal(f.counts().lookupCalls,0);
 }
 for(const body of ['{"old":'+JSON.stringify(keys[0].pem)+',"old":'+JSON.stringify(keys[0].pem)+'}',{old:'not-a-certificate'},'x'.repeat(65537)]){
  const f=fixture();f.setCerts(body);await assert.rejects(f.verify(jwt(keys[0],f.claims()),scope),deny);
 }
 const expired=fixture();expired.advance(2*24*60*60*1000);await assert.rejects(expired.verify(jwt(keys[0],expired.claims()),scope),deny);
});
test('old signed token current self revoke/disabled/deleted/worker or ambiguity deny, no identity cache',async()=>{
 const f=fixture(),token=jwt(keys[0],f.claims());await f.verify(token,scope);
 for(const mutate of [u=>({...u,validSince:String(Number(u.validSince)+1)}),u=>({...u,disabled:true}),u=>({...u,localId:HOST}),u=>({...u,customAttributes:'{"timorWorker":true}'}),u=>({...u,customAttributes:'{"timorWorker":false,"timorWorker":true}'}),u=>({...u,customAttributes:undefined}),u=>({...u,disabled:undefined}),u=>({...u,providerUserInfo:[]}),u=>({...u,providerUserInfo:[{providerId:'google.com',rawId:'replacement'}]})]){
  f.lookupTransform(mutate);await assert.rejects(f.verify(token,scope),deny);
 }
 f.lookupTransform(u=>u);f.lookupOptions({status:400});await assert.rejects(f.verify(token,scope),deny);
 f.lookupOptions({});f.markers({firestore:true,rtdb:false});await assert.rejects(f.verify(token,scope),deny);
 f.markers({firestore:false,rtdb:false});f.friendship({accepted:false,gateOpen:true});await assert.rejects(f.verify(token,scope),deny);
 assert.equal(f.counts().certCalls,1);assert.equal(f.counts().lookupCalls,13);
});
test('single-flight cert cache, abort, scope mismatch, fresh lookup redirect and clock rollback fail closed',async()=>{
 const f=fixture(),t=jwt(keys[0],f.claims());
 const both=await Promise.all([f.verify(t,scope),f.verify(t,scope)]);assert.equal(both.length,2);assert.deepEqual(f.counts(),{certCalls:1,lookupCalls:2});
 const stop=new AbortController();stop.abort();await assert.rejects(f.verify(t,scope,stop.signal),deny);
 await assert.rejects(f.verify(t,{...scope,helperUid:'other-owner'}),deny);
 f.lookupOptions({redirected:true});await assert.rejects(f.verify(t,scope),deny);
 f.advance(-1);await assert.rejects(f.verify(t,scope),deny);assert.equal(f.counts().lookupCalls,3);
});
test('private versioned wire accepts real signed synthetic current self only; unsigned emulator JWT and old wire denied',async t=>{
 // Strict synthetic test injection, no emulator or external network request:
 // the private factory requires its existing exact demo-only context.
 const prior=process.env.FIREBASE_AUTH_EMULATOR_HOST;process.env.FIREBASE_AUTH_EMULATOR_HOST='127.0.0.1:9199';t.after(()=>{if(prior===undefined)delete process.env.FIREBASE_AUTH_EMULATOR_HOST;else process.env.FIREBASE_AUTH_EMULATOR_HOST=prior;});
 const {createDemoPrivateLedger}=require('../../functions/help-private-ledger-draft.cjs');
 const {createDemoPrivateWire}=require('../../functions/help-private-wire-draft.cjs');
 const {canonical,registration,command}=require('../../functions/help-broker.cjs');
 const d=fs.mkdtempSync(path.join(os.tmpdir(),'timor-help-ledger-demo-'));fs.chmodSync(d,0o700);
 const store=createDemoPrivateLedger({directory:d,initialize:true});store.start();t.after(()=>{store.close();fs.rmSync(d,{recursive:true,force:true});});
 const f=fixture('demo-own-guidance-dual-self'),ownerToken=jwt(keys[0],f.claims()),hostToken=jwt(keys[0],f.claims(HOST));
 const actor=async()=>{const p=await f.verify(ownerToken,scope);return {uid:p.uid,role:p.role,authTime:p.authTime,verified:true,googleSubjectSha256:digest};};
 const ownerKey=generateKeyPairSync('ec',{namedCurve:'prime256v1'}),ownerJwk=ownerKey.publicKey.export({format:'jwk'}),a=await actor(),c=store.issueChallenge(store.snapshot().revision,'enroll',a,ownerJwk).result;
 const sig=sign('sha256',Buffer.from(canonical(['timor-help-private-enrollment/v1',a.uid,a.authTime,digest,c.challenge,c.nonce,ownerJwk])),{key:ownerKey.privateKey,dsaEncoding:'ieee-p1363'}).toString('base64url');
 store.consumeChallenge(store.snapshot().revision,'enroll',await actor(),{challenge:c.challenge,nonce:c.nonce,signature:sig});
 const wire=createDemoPrivateWire({project:'demo-own-guidance-dual-self',store,verifySelf:f.verify,syntheticHostUid:HOST}),envelope=data=>({protocol:'private-ledger-v1',data});
 const hostKey=generateKeyPairSync('ec',{namedCurve:'prime256v1'}),hostJwk=hostKey.publicKey.export({format:'jwk'});
 const unsigned=b64('{"alg":"none","kid":"old"}')+'.'+b64(JSON.stringify(f.claims(HOST)))+'.';
 await assert.rejects(wire.call(unsigned,envelope({action:'issueDevice',publicKey:hostJwk})));
 await assert.rejects(wire.call(hostToken,{action:'issueDevice',publicKey:hostJwk}));
 const challenge=await wire.call(hostToken,envelope({action:'issueDevice',publicKey:hostJwk}));
 const proof=sign('sha256',Buffer.from(canonical(registration(HOST,challenge.challenge,challenge.nonce,hostJwk))),{key:hostKey.privateKey,dsaEncoding:'ieee-p1363'}).toString('base64url');
 const reg=await wire.call(hostToken,envelope({action:'registerDevice',challenge:challenge.challenge,nonce:challenge.nonce,signature:proof}));
 assert.equal(reg.ownerUid,OWNER);
 const at=Date.now(),data={action:'command',op:'current',device:reg.device,generation:reg.generation,seq:1,at,payload:{}};
 data.signature=sign('sha256',Buffer.from(canonical(command(HOST,reg.device,reg.generation,1,at,'current',{}))),{key:hostKey.privateKey,dsaEncoding:'ieee-p1363'}).toString('base64url');
 assert.deepEqual(await wire.call(hostToken,envelope(data)),{none:true});
 f.lookupTransform(u=>({...u,validSince:String(Number(u.validSince)+1)}));
 await assert.rejects(wire.call(hostToken,envelope(data)));
 assert.equal(JSON.stringify(store.snapshot().result).includes(hostToken),false);assert.equal(JSON.stringify(store.snapshot().result).includes(ownerToken),false);assert.equal(store.snapshot().result.session,null);
});
test('external abort rejects hanging public certificate transport without caller identity fallback',async()=>{
 const f=fixture(),controller=new AbortController();let requests=0;
 const verify=createFixtureFirebasePublicSelf({project:PROJECT,ownerPin,fetchImpl:()=>{requests++;return new Promise(()=>{});},readSelfMarkers:()=>{throw Error('must not reach markers');},readSelfFriendship:()=>{throw Error('must not reach friendship');}});
 const pending=verify(jwt(keys[0],f.claims()),scope,controller.signal);setTimeout(()=>controller.abort(),20);await assert.rejects(pending,deny);assert.equal(requests,1);
});
