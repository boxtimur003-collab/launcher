import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { localBuildFrames, localOfferFingerprint, LocalBuildReceiver,prepareLocalBuildOffer } from '../src/main/localBuildTransfer';
import { decodeLocalFrame, encodeLocalFrame, localTransferBytes, parseLocalBuildOffer,parseLocalBuildOfferJson,sendLocalFrames, LOCAL_TRANSFER_CHUNK,LOCAL_TRANSFER_HIGH_WATER } from '../src/shared/localBuildTransfer';
import type { BuildManifest } from '../src/shared/buildManifest';
const approved=[{folder:'mods' as const,filename:'own.jar',authorized:true as const}];
const manifest:BuildManifest={schema:1,name:'Test',mcVersion:'26.4',loader:'fabric',loaderVersion:'0.17.2',files:[],unavailable:['mods/own.jar'],managed:[],options:{}};
async function setup(){
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'timor-local-transfer-test-'));
 const src=path.join(root,'src'),temp=path.join(root,'temp');await fs.mkdir(path.join(src,'mods'),{recursive:true});await fs.mkdir(temp);
 const data=Buffer.alloc(LOCAL_TRANSFER_CHUNK*2+15,42);data.set([0x50,0x4b,3,4],0);const file=path.join(src,'mods','own.jar');await fs.writeFile(file,data);
 const offer=await prepareLocalBuildOffer(src,manifest,'sender','recipient',approved);
 const expected={id:offer.id,from:'sender',to:'recipient',bytes:localTransferBytes(offer),fingerprint:localOfferFingerprint(offer)};
 return {root,src,temp,file,data,offer,expected,cleanup:()=>fs.rm(root,{force:true,recursive:true})};
}
test('local transfer exact missing file, immutable consent fingerprint, no private paths',async()=>{
 const x=await setup();try{
   assert.ok(parseLocalBuildOffer(x.offer));
   assert.ok(parseLocalBuildOfferJson(JSON.stringify(x.offer)));
   assert.equal(parseLocalBuildOfferJson(" ".repeat(220001)),null);
   assert.equal(parseLocalBuildOffer({...x.offer,files:[{...x.offer.files[0],filename:'../own.jar'}]}),null);
   assert.equal(parseLocalBuildOffer({...x.offer,files:[{...x.offer.files[0],folder:'saves'}]}),null);
   assert.equal(parseLocalBuildOffer({...x.offer,files:[{...x.offer.files[0],authorized:false}]}),null);
   assert.equal(parseLocalBuildOffer({...x.offer,extra:'ip'}),null);
   assert.equal(parseLocalBuildOffer({...x.offer,issuedAt:Date.now()-1e8}),null);
   await assert.rejects(LocalBuildReceiver.accept(x.temp,{...x.offer,manifest:{...manifest,name:'changed'}},x.expected,new AbortController().signal));
   await assert.rejects(prepareLocalBuildOffer(x.src,manifest,'sender','recipient',[{...approved[0],filename:'..\\own.jar'}]));
   await assert.rejects(prepareLocalBuildOffer(x.src,manifest,'sender','recipient',[{...approved[0],authorized:false as true}]));
 }finally{await x.cleanup();}
});
test('bounded frames transfer exact bytes only into a new private staging directory',async()=>{
 const x=await setup();try{
   const signal=new AbortController().signal,receiver=await LocalBuildReceiver.accept(x.temp,x.offer,x.expected,signal);
   let count=0;
   for await(const frame of localBuildFrames(x.src,x.offer,signal)){
     assert.ok(decodeLocalFrame(frame).payload.length<=LOCAL_TRANSFER_CHUNK);await receiver.frame(frame);count++;
   }
   assert.equal(count,3);const done=await receiver.complete();assert.deepEqual(await fs.readFile(path.join(done.directory,'mods','own.jar')),x.data);
   assert.equal(done.offer.id,x.offer.id);assert.deepEqual(await fs.readFile(x.file),x.data);
 }finally{await x.cleanup();}
});
test('wrong offset, corrupted final byte, incomplete and cancellation fail closed and clean staging',async()=>{
 const x=await setup();try{
   const signal=new AbortController().signal;
   let r=await LocalBuildReceiver.accept(x.temp,x.offer,x.expected,signal);
   await assert.rejects(r.frame(encodeLocalFrame(0,1,x.data.subarray(0,16))));assert.deepEqual(await fs.readdir(x.temp),[]);
   r=await LocalBuildReceiver.accept(x.temp,x.offer,x.expected,signal);
   await assert.rejects(r.complete());assert.deepEqual(await fs.readdir(x.temp),[]);
   r=await LocalBuildReceiver.accept(x.temp,x.offer,x.expected,signal);
   await assert.rejects(async()=>{for await(const frame of localBuildFrames(x.src,x.offer,signal)){const copy=frame.slice();copy[copy.length-1]^=1;await r.frame(copy);}});
   assert.deepEqual(await fs.readdir(x.temp),[]);
   const controller=new AbortController();r=await LocalBuildReceiver.accept(x.temp,x.offer,x.expected,controller.signal);
   controller.abort();await r.abort();assert.deepEqual(await fs.readdir(x.temp),[]);
 }finally{await x.cleanup();}
});
test('sender rejects changed bytes and symbolic links',async()=>{
 const x=await setup();try{
   x.data[10]^=1;await fs.writeFile(x.file,x.data);
   await assert.rejects(async()=>{for await(const _frame of localBuildFrames(x.src,x.offer,new AbortController().signal)){assert.ok(_frame);}});
   await fs.rename(x.file,x.file+'.real');
   await fs.symlink(x.file+'.real',x.file);
   await assert.rejects(prepareLocalBuildOffer(x.src,manifest,'sender','recipient',approved));
 }finally{await x.cleanup();}
});
test('backpressure, oversized frame rejection, closed channel and cancellation',async()=>{
 const frame=encodeLocalFrame(0,0,new Uint8Array([0x50,0x4b,3,4]));
 assert.throws(()=>encodeLocalFrame(0,0,new Uint8Array(LOCAL_TRANSFER_CHUNK+1)));
 assert.throws(()=>decodeLocalFrame(new Uint8Array(7)));
 const channel={bufferedAmount:LOCAL_TRANSFER_HIGH_WATER,readyState:'open',sent:0,send(){this.sent++;}};
 async function* frames(){yield frame;}
 const c=new AbortController();
 const pending=sendLocalFrames(channel,frames(),c.signal,Date.now()+1000,async expected=>expected);
 await new Promise(r=>setTimeout(r,40));assert.equal(channel.sent,0);
 channel.bufferedAmount=0;await pending;assert.equal(channel.sent,1);
 await assert.rejects(sendLocalFrames(channel,frames(),c.signal,Date.now()+1000,async expected=>({...expected,nextOffset:999})));
 channel.readyState='closed';await assert.rejects(sendLocalFrames(channel,frames(),c.signal,Date.now()+1000,async expected=>expected));
 c.abort();await assert.rejects(sendLocalFrames(channel,frames(),c.signal,Date.now()+1000,async expected=>expected));
});
