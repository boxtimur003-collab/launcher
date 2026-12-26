import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {makeDiagnosticWorker} from './owner-self-diagnostic-temporary-stage.mjs';
const original=fs.readFileSync('web/sw.js','utf8'),candidate=makeDiagnosticWorker(original);
const origin='https://timurcall.web.app',temp=origin+'/owner-self-diagnostic/',ordinary=origin+'/index.html',other=origin+'/owner-self-diagnostics/';
function worker(source){
 const listeners=new Map(),storage=new Map([[temp,'stale'],[temp+'permit.json?fresh=old','old-marker'],[ordinary,'ordinary'],[other,'other']]);let network=false,claims=0;
 const cache={keys:async()=>[...storage.keys()].map(x=>new Request(x)),delete:async k=>storage.delete(k.url),match:async k=>storage.get(k.url),put:async(k,v)=>{storage.set(k.url,v);}};
 const self={location:{origin},addEventListener:(type,fn)=>listeners.set(type,fn),skipWaiting:()=>{},clients:{claim:async()=>{claims++;}}};
 vm.runInNewContext(source,{URL,Request,Response,caches:{keys:async()=>['timor-web-v67'],open:async()=>cache,delete:async()=>true,match:async k=>storage.get(k.url)},self,fetch:async()=>{if(!network)throw Error('offline');return new Response('fresh');},Promise});
 const receive=(url,method='GET')=>{let response=null;listeners.get('fetch')({request:new Request(url,{method}),respondWith:p=>{response=p;}});return response;};
 return{listeners,storage,receive,network:v=>{network=v;},claims:()=>claims};
}
test('actual published worker can serve stale temporary route; staged worker bypasses exact route and permit even offline',async()=>{
 const old=worker(original),fresh=worker(candidate);assert.equal(await old.receive(temp),'stale');
 assert.equal(old.listeners.has('message'),false);
 for(const u of [temp,temp+'permit.json?fresh=old',temp+'assets/index.js',origin+'/owner-self-diagnostic'])assert.equal(fresh.receive(u),null);
 assert.equal(await fresh.receive(ordinary),'ordinary');assert.equal(await fresh.receive(other),'other');
 assert.equal(fresh.receive(origin+'/ordinary','POST'),null);assert.equal(fresh.receive('https://other.invalid/'),null);
});
test('staged SW activation purges only temporary route; exact message acknowledgment, ordinary cache preserved',async()=>{
 const w=worker(candidate);let job;w.listeners.get('activate')({waitUntil:p=>{job=p;}});await job;
 assert.equal(w.storage.has(temp),false);assert.equal(w.storage.has(temp+'permit.json?fresh=old'),false);assert.equal(w.storage.get(ordinary),'ordinary');assert.equal(w.storage.get(other),'other');assert.equal(w.claims(),1);
 let reply;w.listeners.get('message')({data:{protocol:'timor-owner-self-diag-v1'},ports:[{postMessage:v=>{reply=v;}}]});assert.equal(reply.protocol,'timor-owner-self-diag-v1');
 reply=null;w.listeners.get('message')({data:{protocol:'timor-owner-self-diag-v1',extra:true},ports:[{postMessage:v=>{reply=v;}}]});assert.equal(reply,null);
 assert.throws(()=>makeDiagnosticWorker(original+'\n'));
});
