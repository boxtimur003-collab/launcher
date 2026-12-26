import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {makeDiagnosticWorker} from './owner-self-diagnostic-temporary-stage.mjs';
const original=fs.readFileSync('web/sw.js','utf8'),candidate=makeDiagnosticWorker(original);
const origin='https://timurcall.web.app',temp=origin+'/owner-self-diagnostic/',ordinary=origin+'/index.html',other=origin+'/owner-self-diagnostics/';
function worker(source){
 const listeners=new Map(),storage=new Map([[temp,'stale'],[temp+'permit.json?fresh=old','old-marker'],[ordinary,'ordinary'],[other,'other']]);let network=false,claims=0,state='activating',failDelete=false,holdDelete=null;
 const cache={keys:async()=>[...storage.keys()].map(x=>new Request(x)),delete:async k=>{if(holdDelete)await holdDelete;if(failDelete)return false;return storage.delete(k.url);},match:async k=>storage.get(k.url),put:async(k,v)=>{storage.set(k.url,v);}};
 const self={location:{origin},registration:{active:{get state(){return state;}}},addEventListener:(type,fn)=>listeners.set(type,fn),skipWaiting:()=>{},clients:{claim:async()=>{claims++;}}};
 vm.runInNewContext(source,{URL,Request,Response,caches:{keys:async()=>['timor-web-v67'],open:async()=>cache,delete:async()=>true,match:async k=>storage.get(k.url)},self,fetch:async()=>{if(!network)throw Error('offline');return new Response('fresh');},Promise});
 const receive=(url,method='GET')=>{let response=null;listeners.get('fetch')({request:new Request(url,{method}),respondWith:p=>{response=p;}});return response;};
 return{listeners,storage,receive,network:v=>{network=v;},claims:()=>claims,setState:v=>{state=v;},failDelete:()=>{failDelete=true;},holdDelete:p=>{holdDelete=p;}};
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
 const ask=(protocol='timor-owner-self-diag-v2',data={protocol})=>{let reply,job;w.listeners.get('message')({data,ports:[{postMessage:v=>{reply=v;}}],waitUntil:p=>{job=p;}});return{reply:()=>reply,job};};
 assert.equal(ask().job,undefined); // browser activating, even after purge: no ACK
 w.setState('activated');
 const ok=ask();await ok.job;assert.equal(ok.reply().protocol,'timor-owner-self-diag-v2');
 assert.equal(ask('timor-owner-self-diag-v1').job,undefined);
 assert.equal(ask('timor-owner-self-diag-v2',{protocol:'timor-owner-self-diag-v2',extra:true}).job,undefined);
 // A late stale write (including after a worker process restart) is removed
 // before ACK; held purge and unsuccessful delete must never acknowledge.
 w.storage.set(temp,'late');let release;
 w.holdDelete(new Promise(r=>{release=r;}));const pending=ask();assert.equal(pending.reply(),undefined);release();await pending.job;
 assert.equal(pending.reply().protocol,'timor-owner-self-diag-v2');assert.equal(w.storage.has(temp),false);
 w.storage.set(temp,'late2');w.failDelete();const failed=ask();await failed.job;assert.equal(failed.reply(),undefined);
 assert.throws(()=>makeDiagnosticWorker(original+'\n'));
});
test('failed activation never acknowledges even if browser reports activated',async()=>{
 const w=worker(candidate);w.failDelete();let job;
 w.listeners.get('activate')({waitUntil:p=>{job=p;}});await assert.rejects(job);
 w.setState('activated');let called=false;
 w.listeners.get('message')({data:{protocol:'timor-owner-self-diag-v2'},ports:[{postMessage:()=>{called=true;}}],waitUntil:()=>{called=true;}});
 assert.equal(called,false);assert.equal(w.claims(),0);
});
