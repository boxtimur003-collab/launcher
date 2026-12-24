import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {createAccess,normalizeScope,MediaError} from '../access.mjs';
import {makeStorage,safeName,validatedType,rangeFor,parseUpload} from '../storage.mjs';
import {API,createChatMediaServer} from '../server.mjs';

const dm={type:'dm',chatId:'alice_bob'};
const group={type:'group',groupId:'g1',channelId:'text1'};
const png=Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c6360000000020001e527defc0000000049454e44ae426082','hex');
function hash(b){return createHash('sha256').update(b).digest('hex')}
const tokens=new Map(['alice','bob','eve'].map(uid=>[uid,{uid,email:uid+'@test.invalid',email_verified:true}]));
function fake(){
 const fsData=new Map([['friendships/alice_bob',{users:['alice','bob'],status:'accepted'}],['config/chatMedia',{enabled:true,protocol:1}]]);
 const dbData=new Map([['groups/g1',{owner:'alice'}],['channels/g1/text1',{type:'text'}],['groupMembers/g1/alice',{name:'Alice'}],['groupMembers/g1/bob',{name:'Bob'}]]);
 const access=createAccess({verifyToken:async token=>{if(token==='unavailable')throw Object.assign(Error('403'),{code:'permission-denied'});if(!tokens.has(token))throw Object.assign(Error('bad token'),{code:'auth/invalid-id-token'});return tokens.get(token)},firestoreGet:async p=>fsData.get(p)??null,rtdbGet:async p=>dbData.get(p)??null});
 return {access,fsData,dbData};
}
const auth=(uid)=>({Authorization:'Bearer '+uid});
function uploadHeaders(scope,kind,name,bytes,mime='image/png',uid='alice'){
 return {...auth(uid),'Content-Type':mime,'X-Timor-Scope':JSON.stringify(scope),'X-Timor-Kind':kind,'X-Timor-Name':encodeURIComponent(name),'X-Timor-Size':String(bytes.length),'X-Timor-Sha256':hash(bytes)};
}
async function fixture(t,limits={},opts={}){
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'timor-chat-media-test-'));
 const {access,fsData,dbData}=fake();
 const storage=await makeStorage(root,{reserveBytes:0,...limits});
 const server=createChatMediaServer({access,storage,...opts});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const origin='http://127.0.0.1:'+server.address().port;
 t.after(async()=>{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));await fs.rm(root,{recursive:true,force:true})});
 const upload=(scope=dm,kind='media',name='photo.png',bytes=png,mime='image/png',uid='alice',extra={})=>fetch(origin+API+'/attachments',{method:'POST',headers:{...uploadHeaders(scope,kind,name,bytes,mime,uid),...extra},body:bytes});
 const download=(id,uid='bob',headers={},method='GET')=>fetch(origin+API+'/attachments/'+id,{headers:{...auth(uid),...headers},method});
 return {origin,root,storage,access,fsData,dbData,upload,download};
}

test('verified identity, strict scope parsing, member ACL and both PIN gates',async()=>{
 const {access,fsData,dbData}=fake();
 assert.equal(normalizeScope({type:'group',groupId:42,channelId:'a'}),null);
 assert.equal(normalizeScope({...dm,uid:'alice'}),null);
 await assert.rejects(access.identity('Media adminsecret'),e=>e.status===401);
 await assert.rejects(access.identity('Bearer invalid'),e=>e.status===401);
 await assert.rejects(access.identity('Bearer unavailable'),e=>e.status===503);
 const alice=await access.identity('Bearer alice'),bob=await access.identity('Bearer bob'),eve=await access.identity('Bearer eve');
 await access.authorize(alice,dm,true);await access.authorize(bob,dm,false);
 await assert.rejects(access.authorize(eve,dm),e=>e.status===403);
 await assert.rejects(access.authorize(alice,{...dm,chatId:'bob_alice'}),e=>e.status===403);
 await access.authorize(bob,group,true);
 dbData.set('groupSettings/g1',{membersSend:false});
 await assert.rejects(access.authorize(bob,group,true),e=>e.status===403);
 await access.authorize(bob,group,false);await access.authorize(alice,group,true);
 dbData.set('groupAdmins/g1/bob',{delete:false,channels:false});await access.authorize(bob,group,true);
 dbData.set('channels/g1/text1',{type:'voice'});await assert.rejects(access.authorize(bob,group),e=>e.status===403);
 dbData.set('gate/on',true);dbData.set('gate/pin','secret-pin');await assert.rejects(access.authorize(alice,dm),e=>e.status===403);
 dbData.set('gate/ok/alice','secret-pin');fsData.set('gate/main',{on:true,pin:'another'});await assert.rejects(access.authorize(alice,dm),e=>e.status===403);
 fsData.set('gateOk/alice',{pin:'another'});await access.authorize(alice,dm);
 fsData.set('deletedAccounts/alice',{});await assert.rejects(access.authorize(alice,dm),e=>e.status===403);
});

test('secure file roundtrip, SHA, opaque name and authenticated Range/HEAD, revocation current',async t=>{
 const f=await fixture(t);const upload=await f.upload(dm,'media','../котик.png');
 assert.equal(upload.status,201);const meta=await upload.json();
 assert.match(meta.id,/^vps-[a-f0-9]{32}$/);assert.equal(meta.sha256,hash(png));assert.equal(meta.size,png.length);assert.equal(meta.kind,'media');assert.ok(!('owner' in meta));
 assert.equal((await f.download(meta.id,'eve')).status,404);
 const response=await f.download(meta.id);
 assert.equal(response.status,200);assert.equal(response.headers.get('x-content-type-options'),'nosniff');assert.equal(response.headers.get('cache-control'),'private, no-store');assert.equal(response.headers.get('x-timor-sha256'),hash(png));
 assert.deepEqual(Buffer.from(await response.arrayBuffer()),png);
 const part=await f.download(meta.id,'bob',{Range:'bytes=3-9'});
 assert.equal(part.status,206);assert.equal(part.headers.get('content-range'),`bytes 3-9/${png.length}`);assert.deepEqual(Buffer.from(await part.arrayBuffer()),png.subarray(3,10));
 const head=await f.download(meta.id,'bob',{},'HEAD');assert.equal(head.status,200);assert.equal(Number(head.headers.get('x-timor-size')),png.length);
 assert.equal((await f.download(meta.id,'bob',{Range:'bytes=9999-'})).status,416);
 f.fsData.delete('friendships/alice_bob');assert.equal((await f.download(meta.id,'alice')).status,404);
 assert.equal((await f.download(meta.id,'bob')).status,404);
 assert.ok((await fs.readdir(f.root)).includes(meta.id),'revocation does not delete bytes');
});

test('group channel membership and write settings checked; revoked member loses access',async t=>{
 const f=await fixture(t);const r=await f.upload(group,'media','photo.png',png,'image/png','bob');assert.equal(r.status,201);const {id}=await r.json();
 assert.equal((await f.download(id,'alice')).status,200);
 f.dbData.set('groupSettings/g1',{membersSend:false});
 assert.equal((await f.upload(group,'media','photo.png',png,'image/png','bob')).status,403);
 assert.equal((await f.download(id,'bob')).status,200);
 f.dbData.delete('groupMembers/g1/bob');assert.equal((await f.download(id,'bob')).status,404);
 f.dbData.delete('channels/g1/text1');assert.equal((await f.download(id,'alice')).status,404);
});

test('reject deceptive media, executables, unsafe filenames, invalid hash; staged failures leave no files',async t=>{
 const f=await fixture(t);
 assert.equal((await f.upload(dm,'media','photo.png',Buffer.from('<html>attack</html>'),'image/png')).status,415);
 assert.equal((await f.upload(dm,'file','harmless.txt',Buffer.from('MZfake executable'),'application/octet-stream')).status,415);
 assert.equal((await f.upload(dm,'file','danger.exe',Buffer.from('text'),'application/octet-stream')).status,415);
 assert.equal((await f.upload(dm,'media','x.png',png,'image/png','alice',{'X-Timor-Sha256':'0'.repeat(64)})).status,422);
 assert.equal((await f.upload(dm,'media','x.png',png,'image/png','alice',{'X-Timor-Scope':JSON.stringify({...dm,owner:'eve'})})).status,400);
 assert.deepEqual(await fs.readdir(f.root),[]);
 const good=await f.upload(dm,'file','../../name.txt',Buffer.from('hello'),'text/plain');assert.equal(good.status,201);
 const {id}=await good.json();const r=await f.download(id);
 assert.equal(r.headers.get('content-type'),'application/octet-stream');
 assert.match(r.headers.get('content-disposition'),/^attachment;/);
 assert.equal(await r.text(),'hello');assert.ok(!safeName('../a\r\n/b').includes('/'));
});

test('per-user and global quota, max size, rate limit, restart retains quota',async t=>{
 const f=await fixture(t,{maxBytes:200,userBytes:png.length+1,totalBytes:png.length+1,reserveBytes:0});
 assert.equal((await f.upload()).status,201);assert.equal((await f.upload()).status,507);
 const restored=await makeStorage(f.root,{reserveBytes:0,maxBytes:200,userBytes:png.length+1,totalBytes:png.length+1});
 await assert.rejects(restored.save(null,'alice',{size:png.length},async()=>{}),e=>e.status===507);
 const over=Buffer.alloc(201);assert.equal((await f.upload(dm,'file','large.txt',over,'text/plain')).status,413);
});

test('server never accepts shared admin code, redirects, untrusted origin or unverified Firebase',async t=>{
 const f=await fixture(t,{}, {rate:{requests:3,uploads:1}});
 assert.equal((await f.upload(dm,'media','x.png',png,'image/png','invalid')).status,401);
 assert.equal((await f.upload(dm,'media','x.png',png,'image/png','unavailable')).status,503);
 assert.equal((await f.upload(dm,'media','x.png',png,'image/png','alice',{Authorization:'Media fake'})).status,401);
 assert.equal((await f.upload(dm,'media','x.png',png,'image/png','alice',{Origin:'https://evil.invalid'})).status,403);
 const r=await f.upload();assert.equal(r.status,201);
 assert.equal((await f.upload()).status,429);
 assert.equal((await fetch(f.origin+API+'/attachments',{method:'DELETE',headers:auth('alice')})).status,404);
});

test('range and metadata bounds, signature classification',()=>{
 assert.deepEqual(rangeFor('bytes=-3',10),{partial:true,start:7,end:9});
 assert.equal(rangeFor('bytes=0-2,4-5',10),null);
 assert.equal(rangeFor('bytes=9-3',10),null);
 assert.equal(validatedType('media','image/png',png,'x.png'),'image/png');
 assert.throws(()=>validatedType('media','image/jpeg',png,'x.jpg'),e=>e.status===415);
 assert.throws(()=>parseUpload({headers:{}}),MediaError);
});

test('shared website/EXE/APK client roundtrip, configuration, integrity, current authorization',async t=>{
 const {createChatStorage,enabledConfig,VPS_ORIGIN}=await import('../../../web/assets/chat-storage.mjs');
 assert.equal(enabledConfig({exists:()=>false,metadata:{fromCache:false}}),false);
 assert.equal(enabledConfig({exists:()=>true,metadata:{fromCache:false},data:()=>({protocol:1,enabled:true})}),true);
 assert.throws(()=>enabledConfig({exists:()=>false,metadata:{fromCache:true}}));
 assert.throws(()=>enabledConfig({exists:()=>true,metadata:{fromCache:false},data:()=>({enabled:'true'})}));
 assert.throws(()=>enabledConfig({exists:()=>false}));
 assert.throws(()=>enabledConfig({exists:()=>true,data:()=>({enabled:true,protocol:1}),metadata:{fromCache:false,hasPendingWrites:true}}));
 const f=await fixture(t);let user='alice';
 const transport=(url,options)=>{
  assert.ok(url.startsWith(VPS_ORIGIN+'/chat-media/v1/attachments'));
  assert.equal(options.redirect,'error');assert.equal(options.cache,'no-store');
  assert.equal(options.headers.Authorization,'Bearer '+user);
  return fetch(url.replace(VPS_ORIGIN,f.origin),options);
 };
 const client=createChatStorage(()=>({uid:user,getIdToken:async()=>user}),transport,true);
 const marker=await client.upload(new Blob([png],{type:'image/png'}),'media','котик.png',dm);
 assert.match(marker,/^\[\[file:vps-[a-f0-9]{32}:media:котик\.png\]\]$/);
 const id=marker.split(':')[1];user='bob';const result=await client.download(id,'media');
 assert.equal(result.mime,'image/png');assert.deepEqual(Buffer.from(await result.blob.arrayBuffer()),png);
 await assert.rejects(client.download(id,'file'));
 user='eve';await assert.rejects(client.download(id,'media'));
 await assert.rejects(client.upload(new Blob([png],{type:'image/png'}),'media','x.png',dm));
 assert.ok((await fs.readdir(f.root)).includes(id));
});


test('server-side activation is fail-closed; disabled/missing config refuses new objects but retains access to existing',async t=>{
 const f=await fixture(t);
 f.fsData.delete('config/chatMedia');assert.equal((await f.upload()).status,503);
 assert.deepEqual(await fs.readdir(f.root),[]);
 f.fsData.set('config/chatMedia',{enabled:true,protocol:1});
 const r=await f.upload();assert.equal(r.status,201);const {id}=await r.json();
 f.fsData.set('config/chatMedia',{enabled:false,protocol:1});
 assert.equal((await f.upload()).status,503);
 assert.equal((await f.download(id,'bob')).status,200);
 assert.equal((await f.download(id,'eve')).status,404);
 f.fsData.set('config/chatMedia',{enabled:true,protocol:2});assert.equal((await f.upload()).status,503);
 assert.deepEqual(await fs.readdir(f.root),[id]);
});


test('client rejects malformed responses and aborts transport; account swaps do not deliver private bytes',async()=>{
 const {createChatStorage}=await import('../../../web/assets/chat-storage.mjs');
 let uid='alice',signal,seen=0;
 const getUser=()=>({uid,getIdToken:async()=>uid});
 const id='vps-'+'0'.repeat(32);
 const headers={'Content-Type':'image/png','X-Timor-Size':String(png.length),'Content-Length':String(png.length),'X-Timor-Kind':'media','X-Timor-Sha256':hash(png)};
 const bad=createChatStorage(getUser,async(_url,options)=>{
  signal=options.signal;
  return new Response(png,{headers:{...headers,'X-Timor-Sha256':'f'.repeat(64)}});
 },true);
 await assert.rejects(bad.download(id,'media'),/проверку/);assert.equal(signal.aborted,true);
 const swap=createChatStorage(getUser,async(_url,options)=>{
  signal=options.signal;
  return new Response(new ReadableStream({pull(controller){seen++;controller.enqueue(png);controller.close();uid='bob'}}),{headers});
 },true);
 uid='alice';await assert.rejects(swap.download(id,'media'));assert.equal(seen,1);assert.equal(signal.aborted,true);
 const malformed=createChatStorage(getUser,async(_url,options)=>{
  signal=options.signal;
  return new Response('x'.repeat(5000),{status:500});
 },true);
 await assert.rejects(malformed.download(id,'media'),/HTTP 500/);assert.equal(signal.aborted,true);
});

test('activation changed during a streamed upload prevents commit and deletes only its partial data',async t=>{
 const f=await fixture(t);const bytes=Buffer.alloc(64*1024,65);
 let sendRest;
 const rest=new Promise(resolve=>{sendRest=resolve});
 const body=new ReadableStream({async start(controller){controller.enqueue(bytes.subarray(0,1024));await rest;controller.enqueue(bytes.subarray(1024));controller.close()}});
 const pending=fetch(f.origin+API+'/attachments',{method:'POST',headers:uploadHeaders(dm,'file','synthetic.txt',bytes,'text/plain'),body,duplex:'half'});
 let partial=false;
 for(let i=0;i<200;i++){
   partial=(await fs.readdir(f.root)).some(name=>name.endsWith('.part'));
   if(partial)break;
   await new Promise(resolve=>setTimeout(resolve,5));
 }
 f.fsData.set('config/chatMedia',{enabled:false,protocol:1});
 sendRest();
 assert.ok(partial,'stream entered private partial storage before toggle');
 const r=await pending;assert.equal(r.status,503);
 assert.deepEqual(await fs.readdir(f.root),[]);
});

test('website service worker never intercepts authenticated same-origin API or private attachment paths',async()=>{
 const {runInNewContext}=await import('node:vm');
 const source=await fs.readFile(new URL('../../../web/sw.js',import.meta.url),'utf8');
 const handlers={};const origin='https://timurcall.web.app';
 runInNewContext(source,{URL,self:{location:{origin},addEventListener:(name,fn)=>{handlers[name]=fn}},Request,fetch:()=>new Promise(()=>{})});
 let intercepted=0;
 const fake=(url,headers={})=>({request:new Request(url,{headers}),respondWith:()=>{intercepted++}});
 handlers.fetch(fake(origin+'/chat-media/v1/attachments/vps-test'));
 handlers.fetch(fake(origin+'/private-api',{Authorization:'Bearer synthetic'}));
 handlers.fetch(fake('https://31-56-196-196.sslip.io/chat-media/v1/attachments/vps-test'));
 assert.equal(intercepted,0);
 handlers.fetch(fake(origin+'/assets/theme.css'));assert.equal(intercepted,1);
});


test('default build cannot request VPS bytes or exchange a token even for a forged marker',async()=>{
 const {createChatStorage,VPS_CLIENT_PILOT}=await import('../../../web/assets/chat-storage.mjs');
 assert.equal(VPS_CLIENT_PILOT,false);
 let tokens=0,network=0;
 const c=createChatStorage(()=>({uid:'alice',getIdToken:async()=>{tokens++;return 'synthetic'}}),async()=>{network++;return new Response()});
 await assert.rejects(c.download('vps-'+'0'.repeat(32),'media'),/отключено/);
 await assert.rejects(c.upload(new Blob([png],{type:'image/png'}),'media','photo.png',dm),/отключено/);
 assert.equal(tokens,0);assert.equal(network,0);
});
