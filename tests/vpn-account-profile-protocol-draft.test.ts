import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import path from 'node:path';
import {nativeVpnProfileBytes,parseProfileRequest,parseProfileReply,parseCloseReply,type VpnProfileRequest} from '../src/main/vpn/accountProfileProtocolDraft';

const server=createRequire(path.resolve('package.json'))('./functions/vpn-account-sync-draft.cjs') as {
 commandBytes(p:{uid:string;authTime:number},x:unknown,w:unknown):Buffer
};
const identity={uid:'fixture-user',authTime:1_800_000_000,authEpoch:'a'.repeat(32)};
const context={session:'1'.repeat(32),nonce:'2'.repeat(32),deviceKeyId:'3'.repeat(64),generation:'4'.repeat(32),sequence:7,at:1_800_000_000_000};
const profileId='5'.repeat(32),keyId='6'.repeat(32);
const ciphertext={v:1,nonce:Buffer.alloc(12,1).toString('base64url'),tag:Buffer.alloc(16,2).toString('base64url'),body:Buffer.from('opaque fixture').toString('base64url')};
const metadata={profileId,revision:1,keyId};
const record={...metadata,tombstone:false,ciphertext};
function request(raw:unknown):VpnProfileRequest{const p=parseProfileRequest(raw);assert(p);return p;}

test('profile command serialization matches actual server function for all allowed operations and explicit close',()=>{
 for(const [raw,w] of [
   [{op:'list',payload:{}},[]],
   [{op:'read',payload:{profileId}},[profileId]],
   [{op:'put',payload:{...metadata,ciphertext}},[profileId,1,keyId,ciphertext.v,ciphertext.nonce,ciphertext.tag,ciphertext.body]],
   [{op:'delete',payload:metadata},[profileId,1,keyId]],
 ] as const){
   const req=request(raw),signed={...context,...req};
   assert.deepEqual(nativeVpnProfileBytes(identity,context,req),server.commandBytes(identity,signed,w));
 }
 const close={op:'close',payload:{}} as const;
 assert.deepEqual(nativeVpnProfileBytes(identity,context,close),server.commandBytes(identity,{...context,...close},[]));
});

test('strict own data request; caller cannot sign arbitrary operation, account, plaintext, path, accessor or malformed cipher',()=>{
 const bad=[
   {op:'attest',payload:{}},{op:'close',payload:{}},{op:'recovery-read',payload:{}},{op:'list',payload:{uid:identity.uid}},
   {op:'read',payload:{profileId,path:'some-file'}},{op:'put',payload:{...metadata,link:'opaque'}},
   {op:'put',payload:{...metadata,ciphertext:{...ciphertext,body:'invalid='}}},
   {op:'put',payload:{...metadata,ciphertext:{...ciphertext,body:Buffer.alloc(32769).toString('base64url')}}},
   {op:'delete',payload:{...metadata,revision:0}},{op:'read',payload:{profileId:'../../file'}},null,[],
 ];
 for(const raw of bad)assert.equal(parseProfileRequest(raw),null);
 let reads=0;const p={...metadata,ciphertext:{...ciphertext}};
 Object.defineProperty(p.ciphertext,'body',{enumerable:true,get(){reads++;return ciphertext.body;}});
 assert.equal(parseProfileRequest({op:'put',payload:p}),null);assert.equal(reads,0);
 const mutable={op:'put',payload:{...metadata,ciphertext:{...ciphertext}}};
 const copied=request(mutable);mutable.payload.ciphertext.body='other';assert(copied.op==='put');assert.equal(copied.payload.ciphertext.body,ciphertext.body);assert(Object.isFrozen(copied.payload.ciphertext));
});

test('profile reply binds record to request and key metadata, with exact echo for mutation',()=>{
 const put=request({op:'put',payload:{...metadata,ciphertext}}),read=request({op:'read',payload:{profileId}}),del=request({op:'delete',payload:{...metadata,revision:2}});
 assert.deepEqual(parseProfileReply(put,{keyId,profile:record}),{keyId,profile:record});
 assert.equal(parseProfileReply(put,{keyId,profile:{...record,revision:2}}),null);
 assert.equal(parseProfileReply(put,{keyId,profile:{...record,ciphertext:{...ciphertext,body:Buffer.from('changed').toString('base64url')}}}),null);
 assert.equal(parseProfileReply(read,{keyId,profile:{...record,keyId:'7'.repeat(32)}}),null);
 assert.equal(parseProfileReply(read,{keyId,profile:{...record,profileId:'8'.repeat(32)}}),null);
 assert.deepEqual(parseProfileReply(read,{keyId,profile:null}),{keyId,profile:null});
 const tombstone={...metadata,revision:2,tombstone:true,ciphertext:null};
 assert.deepEqual(parseProfileReply(del,{keyId,profile:tombstone}),{keyId,profile:tombstone});
 assert.equal(parseProfileReply(del,{keyId,profile:{...tombstone,ciphertext}}),null);
 assert.equal(parseProfileReply(del,{keyId,profile:{...tombstone,tombstone:false}}),null);
 assert.equal(parseProfileReply(read,{keyId,profile:record,uid:'wrong'}),null);
 assert.equal(parseCloseReply({closed:true}),true);assert.equal(parseCloseReply({closed:true,extra:true}),false);
});

test('lists enforce dense bounded records, unique IDs, 12 active and no accessor evaluation',()=>{
 const list=request({op:'list',payload:{}});
 const good=Array.from({length:12},(_,i)=>({...record,profileId:i.toString(16).padStart(32,'0')}));
 assert(parseProfileReply(list,{keyId,profiles:good}));
 assert.equal(parseProfileReply(list,{keyId,profiles:[...good,{...record,profileId:'f'.repeat(32)}]}),null);
 assert.equal(parseProfileReply(list,{keyId,profiles:[record,record]}),null);
 const tombstone={...record,tombstone:true,ciphertext:null};
 assert(parseProfileReply(list,{keyId,profiles:[...good,tombstone]}));
 const tooMany=Array.from({length:129},(_,i)=>({...tombstone,profileId:i.toString(16).padStart(32,'0')}));
 assert.equal(parseProfileReply(list,{keyId,profiles:tooMany}),null);
 let reads=0;const arr=[record];Object.defineProperty(arr,'0',{enumerable:true,get(){reads++;return record;}});
 assert.equal(parseProfileReply(list,{keyId,profiles:arr}),null);assert.equal(reads,0);
 assert.equal(parseProfileReply(list,{keyId,profiles:new Array(1)}),null);
 const out=parseProfileReply(list,{keyId,profiles:[record]});
 assert(out&&'profiles'in out);record.ciphertext.body='changed';assert.notEqual(out.profiles[0].ciphertext?.body,'changed');record.ciphertext.body=Buffer.from('opaque fixture').toString('base64url');
});
