import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canRunTurnSelfTest, selfTestServers, testTurnRelay, turnTestLabel } from '../web/assets/turn-selftest.mjs';
import { parseTurnDoc } from '../src/shared/turnConfig';
const config = { urls: ['turn:31.56.196.196:3478?transport=udp', 'turn:31.56.196.196:3478?transport=tcp', 'turn:other.invalid:3478'], username: 'test-only', credential: 'fixture-only' };
type TestPeerConfig = {iceTransportPolicy?: string; iceServers?: unknown};
type MakePeer = NonNullable<NonNullable<Parameters<typeof testTurnRelay>[1]>['makePeer']>;
function fixture(mode: 'ok'|'no-relay'|'broken'|'hanging') {
  const peers: FakePeer[] = [], channels: FakeChannel[] = [];
  class FakeChannel {
    readyState = 'connecting'; closed = false; onopen: (()=>void)|null = null; onclose: (()=>void)|null = null; onerror: (()=>void)|null = null; onmessage: ((v:{data:string})=>void)|null = null;
    send(data:string) { if(mode==='ok') queueMicrotask(()=>channels[1-channels.indexOf(this)]?.onmessage?.({data})); }
    close() {this.closed=true;}
  }
  class FakePeer {
    closed=false; onicecandidate: ((e:{candidate:unknown})=>void)|null=null; onicegatheringstatechange=null; onconnectionstatechange=null; ondatachannel: ((e:{channel:FakeChannel})=>void)|null=null;
    constructor(public cfg:TestPeerConfig) { peers.push(this); }
    createDataChannel(){const c=new FakeChannel(); channels.push(c);return c;}
    async createOffer(){return { type:'offer',sdp:'' };} async createAnswer(){return {type:'answer',sdp:''};}
    async setLocalDescription(){if(mode!=='hanging'){this.onicecandidate?.({candidate:mode==='no-relay'? {type:'host'}:{type:'relay',candidate:'x typ relay'}});this.onicecandidate?.({candidate:null});}}
    async setRemoteDescription(_desc:unknown){if(peers.indexOf(this)===0&&mode!=='no-relay'&&mode!=='hanging'){const c=new FakeChannel();channels.push(c);peers[1]?.ondatachannel?.({channel:c}); for (const x of channels){x.readyState='open';x.onopen?.();}}}
    async addIceCandidate(c:unknown){assert.equal((c as {type:string}).type,'relay');} close(){this.closed=true;}
  }
  return {peers,channels,makePeer:((cfg:TestPeerConfig)=>new FakePeer(cfg)) as unknown as MakePeer};
}
test('current verified owner and matching token identity required, ordinary, anonymous or stale session denied',()=>{
  const owner = {uid:'owner-fixture',email:'boxtimur003@gmail.com',emailVerified:true};
  assert.equal(canRunTurnSelfTest(owner, owner), true);
  assert.equal(canRunTurnSelfTest(owner, {...owner,uid:'switched'}), false);
  assert.equal(canRunTurnSelfTest(owner, {...owner,emailVerified:false}), false);
  assert.equal(canRunTurnSelfTest(owner, {...owner,isAnonymous:true}), false);
  assert.equal(canRunTurnSelfTest(null, owner), false);
  assert.equal(canRunTurnSelfTest({...owner,email:'other@invalid.test'}, owner), false);
  assert.equal(canRunTurnSelfTest(owner, null), false);
});
test('matches production parsed Firestore config shape',()=>{
  const parsed = parseTurnDoc({...config, updatedAt:{toMillis:()=>123}, updatedBy:'fixture-owner'});
  assert.equal(parsed?.updatedAt,123);assert.deepEqual(selfTestServers(parsed)[0]?.urls, config.urls.slice(0,2));
});
test('only configured authorized VPS, no arbitrary endpoint or missing credential',()=>{
  const servers=selfTestServers(config);assert.deepEqual(servers[0]?.urls,config.urls.slice(0,2));
  assert.deepEqual(selfTestServers({...config, urls:['turn:other.invalid:3478','turn:31.56.196.196:9','turns:31.56.196.196:5349']}),[]);
  assert.deepEqual(selfTestServers({...config,credential:''}),[]);
});
test('two relay-only peers deliver independent random messages in both directions and close',async()=>{
  const f=fixture('ok'), r=await testTurnRelay(config,{makePeer:f.makePeer,timeoutMs:1000});assert.equal(r.status,'ok');assert.equal(r.delivered,2);assert.equal(r.relay,2);assert.ok(r.latencyMs!==null);assert.equal(f.peers.length,2);assert.ok(f.peers.every(p=>p.cfg.iceTransportPolicy==='relay'&&p.closed));assert.ok(f.channels.every(c=>c.closed));assert.doesNotMatch(JSON.stringify(r)+turnTestLabel(r),/fixture-only|31\.56\.196\.196|test-only/);
});
test('missing relay differs from relay with failed data',async()=>{
  for(const [mode,status] of [['no-relay','no-relay'],['broken','transfer-failed']] as const){const f=fixture(mode);const r=await testTurnRelay(config,{makePeer:f.makePeer,timeoutMs:100});assert.equal(r.status,status);assert.ok(f.peers.every(p=>p.closed));assert.ok(f.channels.every(c=>c.closed));}
});
test('cancellation and duplicate run always release resources; no test when unconfigured',async()=>{
  const f=fixture('hanging'), a=new AbortController();const p=testTurnRelay(config,{makePeer:f.makePeer, signal:a.signal});assert.equal((await testTurnRelay(config,{makePeer:()=>{throw Error('duplicate');}})).status,'busy');a.abort();assert.equal((await p).status,'cancelled');assert.ok(f.peers.every(p=>p.closed));assert.ok(f.channels.every(c=>c.closed));assert.equal((await testTurnRelay(null,{makePeer:()=>{throw Error('unconfigured');}})).status,'unconfigured');
  const g=fixture('ok');assert.equal((await testTurnRelay(config,{makePeer:g.makePeer})).status,'ok');
});
