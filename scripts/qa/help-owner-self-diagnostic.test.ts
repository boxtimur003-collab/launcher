import { test } from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { Auth } from 'firebase/auth';
import { createOwnerSelfDiagnosticFixture, ENABLE_OWNER_SELF_DIAGNOSTIC, runOwnerSelfDiagnostic } from '../../src/guidance-web/ownerSelfDiagnostic';
import { OwnerSelfDiagnostic } from '../../src/guidance-web/OwnerSelfDiagnosticPanel';
const UID='synthetic-owner',EMAIL='synthetic@example.invalid',SUBJECT='synthetic-subject',PROJECT='launcher-timor';
const KEY='AIza'+'X'.repeat(35),TOKEN='synthetic.header.signature',URL='https://identitytoolkit.googleapis.com/v1/accounts:lookup?key='+KEY;
const FIELD_NAMES=['completed','identityMatches','disabledFieldPresent','disabledExplicitFalse','disabledExplicitTrue','customAttributesFieldPresent','customAttributesObject','workerClaimAbsent','workerClaimTrue','workerClaimExplicitFalse','validSinceFieldPresent','validSinceValid','authTimeMeetsValidSince','googleSubjectMatches'].sort();
function fixture(){
 let calls=0,tokens=0,focused=true,current=true,body:unknown,ready:Promise<unknown>=Promise.resolve(),fetchReady:Promise<unknown>=Promise.resolve(),status=200,redirected=false,url=URL,headers:Record<string,string>={};
 const controller=new AbortController(),claims={sub:UID,email:EMAIL,email_verified:true,aud:PROJECT,iss:'https://securetoken.google.com/'+PROJECT,auth_time:1000,firebase:{identities:{'google.com':[SUBJECT]}}};
 const user={localId:UID,email:EMAIL,emailVerified:true,disabled:false,customAttributes:'{}',validSince:'999',providerUserInfo:[{providerId:'google.com',rawId:SUBJECT}]};
 body={users:[user]};
 const ports={uid:UID,email:EMAIL,apiKey:KEY,projectId:PROJECT,current:()=>current,focused:()=>focused,signal:controller.signal,
   token:async()=>{tokens++;await ready;return {token:TOKEN,claims,signInProvider:'google.com'};},
   fetchImpl:async(input:RequestInfo|URL,init?:RequestInit)=>{
     calls++;assert.equal(input,URL);assert.equal(init?.method,'POST');assert.equal(init?.redirect,'error');
     assert.equal(init?.credentials,'omit');assert.equal(init?.cache,'no-store');assert.equal(init?.referrerPolicy,'no-referrer');assert.equal(init?.keepalive,false);
     assert.deepEqual(JSON.parse(init?.body as string),{idToken:TOKEN});assert.equal(init?.signal,controller.signal);
     await fetchReady;
     const r=new Response(typeof body==='string'?body:JSON.stringify(body),{status,headers:{'Content-Type':'application/json',...headers}});
     Object.defineProperty(r,'url',{value:url});Object.defineProperty(r,'redirected',{value:redirected});return r;
   }};
 return {run:createOwnerSelfDiagnosticFixture(ports),ports,user,counts:()=>({calls,tokens}),controller,setBody:(v:unknown)=>{body=v;},setFocused:(v:boolean)=>{focused=v;},setCurrent:(v:boolean)=>{current=v;},setReady:(p:Promise<unknown>)=>{ready=p;},setFetchReady:(p:Promise<unknown>)=>{fetchReady=p;},setStatus:(v:number)=>{status=v;},setRedirect:(v:boolean)=>{redirected=v;},setURL:(v:string)=>{url=v;},setHeaders:(v:Record<string,string>)=>{headers=v;}};
}
function assertBooleans(r:unknown){
 assert.ok(r&&typeof r==='object');assert.deepEqual(Object.keys(r).sort(),FIELD_NAMES);assert.ok(Object.values(r).every(v=>typeof v==='boolean'));
 const json=JSON.stringify(r);for(const privateValue of [UID,EMAIL,SUBJECT,KEY,TOKEN,URL,'customAttributes":"'])assert.equal(json.includes(privateValue),false);
}
test('production diagnostic and component hard off before auth, browser or network lookup',async()=>{
 const auth=new Proxy({}, {get(){throw Error('must not touch auth');}}) as Auth;
 assert.equal(ENABLE_OWNER_SELF_DIAGNOSTIC,false);
 const r=await runOwnerSelfDiagnostic(auth,{} as MouseEvent);assertBooleans(r);assert.equal(r.completed,false);
 assert.equal(renderToStaticMarkup(React.createElement(OwnerSelfDiagnostic,{auth})), '');
});
test('explicit click and owner and current focused account required; no idle or untrusted fetch/token',async()=>{
 const f=fixture();assert.equal((await f.run(false,true)).completed,false);assert.equal((await f.run(true,false)).completed,false);
 f.setFocused(false);assert.equal((await f.run(true,true)).completed,false);f.setFocused(true);f.setCurrent(false);assert.equal((await f.run(true,true)).completed,false);
 assert.deepEqual(f.counts(),{tokens:0,calls:0});
});
test('one official HTTPS own self request, bounded booleans only and no write',async()=>{
 const f=fixture(),r=await f.run(true,true);assertBooleans(r);assert.deepEqual(f.counts(),{tokens:1,calls:1});
 assert.equal(r.completed,true);assert.equal(r.identityMatches,true);assert.equal(r.disabledFieldPresent,true);assert.equal(r.disabledExplicitFalse,true);
 assert.equal(r.customAttributesFieldPresent,true);assert.equal(r.customAttributesObject,true);assert.equal(r.workerClaimAbsent,true);assert.equal(r.workerClaimTrue,false);assert.equal(r.validSinceValid,true);assert.equal(r.authTimeMeetsValidSince,true);assert.equal(r.googleSubjectMatches,true);
});
test('missing fields are not inferred, explicit worker booleans and validSince status only',async()=>{
 const f=fixture();f.setBody({users:[{...f.user,disabled:undefined,customAttributes:undefined,validSince:undefined}]});let r=await f.run(true,true);assertBooleans(r);
 assert.equal(r.completed,true);assert.equal(r.identityMatches,true);assert.equal(r.disabledFieldPresent,false);assert.equal(r.disabledExplicitFalse,false);assert.equal(r.customAttributesFieldPresent,false);assert.equal(r.workerClaimAbsent,false);assert.equal(r.validSinceFieldPresent,false);assert.equal(r.authTimeMeetsValidSince,false);
 f.setBody({users:[{...f.user,disabled:true,customAttributes:'{"timorWorker":true,"otherPrivateClaim":"not-output"}',validSince:'1001'}]});r=await f.run(true,true);assertBooleans(r);assert.equal(JSON.stringify(r).includes('otherPrivateClaim'),false);
 assert.equal(r.disabledExplicitTrue,true);assert.equal(r.workerClaimTrue,true);assert.equal(r.workerClaimAbsent,false);assert.equal(r.authTimeMeetsValidSince,false);
 f.setBody({users:[{...f.user,customAttributes:'{"timorWorker":false}'}]});r=await f.run(true,true);assert.equal(r.workerClaimExplicitFalse,true);
 f.setBody({users:[{...f.user,customAttributes:'{"timorWorker":false,"timorWorker":true}'}]});r=await f.run(true,true);assert.equal(r.customAttributesFieldPresent,true);assert.equal(r.customAttributesObject,false);assert.equal(r.workerClaimTrue,false);assert.equal(r.workerClaimExplicitFalse,false);
});
test('wrong self suppresses all other observations, malformed/oversize/redirect errors generic',async()=>{
 const f=fixture();f.setBody({users:[{...f.user,localId:'other-user',disabled:true,customAttributes:'{"timorWorker":true}'}]});let r=await f.run(true,true);assertBooleans(r);assert.equal(r.completed,true);assert.equal(r.identityMatches,false);assert.equal(r.disabledFieldPresent,false);assert.equal(r.workerClaimTrue,false);
 f.setBody('{"users":[{"localId":"a","localId":"b"}]}');r=await f.run(true,true);assert.equal(r.completed,false);
 f.setBody('x'.repeat(32769));r=await f.run(true,true);assert.equal(r.completed,false);
 f.setBody({users:[f.user]});f.setHeaders({'Content-Length':'32769'});r=await f.run(true,true);assert.equal(r.completed,false);
 f.setHeaders({});f.setRedirect(true);r=await f.run(true,true);assert.equal(r.completed,false);
 f.setRedirect(false);f.setURL('https://different.invalid/');r=await f.run(true,true);assert.equal(r.completed,false);
 f.setURL(URL);f.setStatus(400);r=await f.run(true,true);assert.equal(r.completed,false);
});
test('auth replacement while token retrieval and focus loss while response pending cannot report result',async()=>{
 const f=fixture();let release!:()=>void;f.setReady(new Promise<void>(r=>release=r));
 const pending=f.run(true,true);f.setCurrent(false);release();assert.equal((await pending).completed,false);assert.equal(f.counts().calls,0);
 const g=fixture();let received!:()=>void;g.setFetchReady(new Promise<void>(r=>received=r));
 const next=g.run(true,true);while(!g.counts().calls)await Promise.resolve();g.setFocused(false);received();assert.equal((await next).completed,false);
 const h=fixture();h.setFetchReady(new Promise(()=>undefined));const aborted=h.run(true,true);while(!h.counts().calls)await Promise.resolve();h.controller.abort();assert.equal((await aborted).completed,false);
});
