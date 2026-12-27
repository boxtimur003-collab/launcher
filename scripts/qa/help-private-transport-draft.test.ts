import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { GuidanceAuth } from '../../src/renderer/social/helpGuidance';
import type { GuidanceTokenSource } from '../../src/renderer/social/helpHostVdsTransport';
import { ENABLE_PRIVATE_GUIDANCE_TRANSPORT, connectPrivateHostVdsGuidance, connectPrivateHostVdsGuidanceFixture, createPrivateHostVdsTransportFixture } from '../../src/renderer/social/helpPrivateTransportDraft';
const {verifyProof,registration,command}=require('../../functions/help-broker.cjs');
const URL='https://private-guidance-transport.example.invalid/fixture/v1',UID='synthetic-host',TOKEN='synthetic.header.signature';
function fixture(){
 let auth:GuidanceAuth|null={uid:UID,epoch:'epoch-1'},tokens=0,calls=0,mode='normal',ready:Promise<unknown>=Promise.resolve(),replyReady:Promise<unknown>=Promise.resolve(),key:unknown;
 const listeners=new Set<()=>void>(),ops:string[]=[];
 const source:GuidanceTokenSource={current:()=>auth,subscribe:fn=>{listeners.add(fn);return()=>listeners.delete(fn);},async token(expected,signal,owner){tokens++;assert.deepEqual(expected,{uid:UID,epoch:'epoch-1'});assert.equal(owner,false);await ready;return signal.aborted?null:TOKEN;}};
 const fetchImpl=async(input:RequestInfo|URL,init?:RequestInit)=>{
  calls++;assert.equal(input,URL);assert.equal(init?.method,'POST');assert.equal(init?.redirect,'error');assert.equal(init?.credentials,'omit');assert.equal(init?.cache,'no-store');assert.equal(init?.referrerPolicy,'no-referrer');
  assert.equal((init?.headers as Record<string,string>).Authorization,'Bearer '+TOKEN);
  const e=JSON.parse(init?.body as string);assert.equal(e.protocol,'private-ledger-v1');assert.deepEqual(Object.keys(e).sort(),['data','protocol']);
  const d=e.data;ops.push(d.op??d.action);await replyReady;
  let result:unknown;
  if(d.action==='issueDevice'){key=d.publicKey;result={challenge:'challenge-1',nonce:'a'.repeat(64),expiresAt:Date.now()+10000};}
  else if(d.action==='registerDevice'){
   assert.equal(d.nonce,'a'.repeat(64));assert.equal(verifyProof(key,registration(UID,d.challenge,d.nonce,key),d.signature),true);
   result={device:'host-device',generation:'device-generation',ownerUid:'synthetic-owner',expiresAt:Date.now()+60000};
  }else{
   assert.equal(d.action,'command');assert.equal(d.op,'current');assert.equal(verifyProof(key,command(UID,d.device,d.generation,d.seq,d.at,d.op,d.payload),d.signature),true);result={none:true};
  }
  const body=mode==='legacy'?JSON.stringify({result}):mode==='duplicate'?'{"protocol":"legacy","protocol":"private-ledger-v1","result":{}}':mode==='oversize'?'x'.repeat(16385):JSON.stringify({protocol:'private-ledger-v1',result});
  const r=new Response(body,{status:200,headers:{'Content-Type':'application/json'}});
  Object.defineProperty(r,'url',{value:mode==='wrong-url'?'https://other.invalid/':URL});Object.defineProperty(r,'redirected',{value:mode==='redirect'});return r;
 };
 return {source,fetchImpl,ops,counts:()=>({tokens,calls}),mode:(v:string)=>{mode=v;},ready:(p:Promise<unknown>)=>{ready=p;},replyReady:(p:Promise<unknown>)=>{replyReady=p;},replace(){auth=null;for(const cb of listeners)cb();}};
}
const issue={protocol:'private-ledger-v1',data:{action:'issueDevice',publicKey:{kty:'EC',crv:'P-256',x:'a'.repeat(43),y:'b'.repeat(43)}}};
test('hard-off production connect never reads auth; explicit synthetic versioned client signs registration nonce and current',async()=>{
 const source=new Proxy({}, {get(){throw Error('must not read source');}}) as GuidanceTokenSource;
 assert.equal(ENABLE_PRIVATE_GUIDANCE_TRANSPORT,false);assert.equal(await connectPrivateHostVdsGuidance(source),null);
 const f=fixture(),session=await connectPrivateHostVdsGuidanceFixture(f.source,f.fetchImpl);
 try{assert.equal(session.client.view().identity.verified,true);await session.client.poll();assert.deepEqual(f.ops,['issueDevice','registerDevice','current']);assert.deepEqual(f.counts(),{tokens:3,calls:3});}
 finally{session.close();}
});
test('old envelope/nonce omission rejected before token/network; legacy response never retried',async()=>{
 const f=fixture(),t=createPrivateHostVdsTransportFixture(f.source,f.fetchImpl);await assert.rejects(t.call(issue.data));assert.deepEqual(f.counts(),{tokens:0,calls:0});t.close();
 const g=fixture(),u=createPrivateHostVdsTransportFixture(g.source,g.fetchImpl);await assert.rejects(u.call({protocol:'private-ledger-v1',data:{action:'registerDevice',challenge:'old',signature:'a'.repeat(86)}}));assert.deepEqual(g.counts(),{tokens:0,calls:0});
 const h=fixture();h.mode('legacy');await assert.rejects(connectPrivateHostVdsGuidanceFixture(h.source,h.fetchImpl));assert.deepEqual(h.ops,['issueDevice']);
});
test('wrong endpoint, redirect, ambiguous version and oversize response deny with no fallback',async()=>{
 for(const mode of ['wrong-url','redirect','duplicate','oversize']){const f=fixture();f.mode(mode);await assert.rejects(connectPrivateHostVdsGuidanceFixture(f.source,f.fetchImpl));assert.deepEqual(f.ops,['issueDevice']);}
});
test('auth replacement during token or response prevents use, no retry',async()=>{
 const f=fixture();let release!:()=>void;f.ready(new Promise<void>(r=>release=r));
 const t=createPrivateHostVdsTransportFixture(f.source,f.fetchImpl),pending=t.call(issue);f.replace();release();await assert.rejects(pending);assert.deepEqual(f.counts(),{tokens:1,calls:0});
 const g=fixture();g.replyReady(new Promise(()=>undefined));const u=createPrivateHostVdsTransportFixture(g.source,g.fetchImpl),wait=u.call(issue);
 while(!g.counts().calls)await Promise.resolve();g.replace();await assert.rejects(wait);assert.deepEqual(g.counts(),{tokens:1,calls:1});
});
