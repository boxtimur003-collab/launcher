import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {accountCall,accountErrorMessage,isAccountOwner} from '../web/assets/accounts.js';
const owner={uid:'owner-fixture',email:'boxtimur003@gmail.com',emailVerified:true};
const sample={uid:'fictional-user',name:'Test',email:'test@example.invalid',provider:'password',verified:true,disabled:false};
function fixture(response,{deny=false}={}){
 let listener,job,removed=false,stopped=false,started=0;
 const D={ref:(_,k)=>k,onValue:(k,fn)=>{started++;listener=fn;return()=>{stopped=true;}},set:async(k,v)=>{
   if(v===null){removed=true;return;}if(deny)throw Error('denied');job={path:k,data:JSON.parse(v.payload)};listener({val:()=>({body:JSON.stringify(response)})});
 }};
 return {D,state:()=>({job,removed,stopped,started})};
}
test('ordinary account load is owner-authenticated server-only, no Google popup/fetch',async t=>{
 const h=fixture({result:{accounts:[sample,{...sample,uid:owner.uid,protected:false,refreshToken:'fake-do-not-forward'}],nextPageToken:'next'}}),fetch=t.mock.method(globalThis,'fetch',async()=>{throw Error('unexpected OAuth');});
 const r=await accountCall(owner,{action:'list',pageToken:'prior'},h.D,{});
 assert.equal(fetch.mock.callCount(),0);assert.equal(r.accounts.length,2);assert.equal(r.accounts[1].protected,true);
 assert.equal(r.accounts[1].refreshToken,undefined);assert.equal(r.nextPageToken,'next');
 assert.deepEqual(h.state().job.data,{action:'list',pageToken:'prior'});assert.match(h.state().job.path,/^cinemaJobs\/owner-fixture\/[a-f0-9]{32}$/);assert.ok(h.state().removed&&h.state().stopped);
});
test('unverified or nonowner denied before any listener, OAuth callback or network',async()=>{
 const h=fixture({});let prompts=0;for(const u of [{...owner,emailVerified:false},{...owner,email:'other@example.invalid'},{...owner,uid:''},null]){
  assert.equal(isAccountOwner(u),false);await assert.rejects(accountCall(u,{action:'list'},h.D,{},{getOAuthToken:async()=>{prompts++;return 'mock';}}),e=>e.code==='accounts/owner');
 }
 assert.equal(h.state().started,0);assert.equal(prompts,0);
});
test('server permission failure or malformed page yields safe retry message, no automatic OAuth',async t=>{
 const fetch=t.mock.method(globalThis,'fetch',async()=>{throw Error('unexpected OAuth');});
 for(const h of [fixture({error:'internal server detail containing test credential'}),fixture({result:{accounts:null}}),fixture({}, {deny:true})]){
  await assert.rejects(accountCall(owner,{action:'list'},h.D,{}),e=>{assert.doesNotMatch(accountErrorMessage(e),/credential|internal|403|Firebase/);return true;});
 }
 assert.equal(fetch.mock.callCount(),0);
});
test('explicit Google fallback requests scoped token once, never writes server jobs and normalizes result',async t=>{
 const h=fixture({}),seen=[];let prompts=0;
 const fetch=t.mock.method(globalThis,'fetch',async(url,options)=>{seen.push({url:String(url),headers:options.headers});return {ok:true,status:200,json:async()=>({users:[{localId:'mock',displayName:'Mock',email:'mock@example.invalid',emailVerified:true,createdAt:'not-a-date'}],nextPageToken:'google-next'})};});
 const r=await accountCall(owner,{action:'list',pageToken:'google-prev'},h.D,{},{getOAuthToken:async()=>{prompts++;return 'mock-token';},getProfileName:async()=> 'Nickname'});
 assert.equal(prompts,1);assert.equal(fetch.mock.callCount(),1);assert.equal(h.state().started,0);assert.match(seen[0].url,/nextPageToken=google-prev/);assert.equal(seen[0].headers.Authorization,'Bearer mock-token');assert.equal(r.accounts[0].name,'Nickname');assert.equal(r.accounts[0].registered,'');assert.equal(r.nextPageToken,'google-next');
});
test('expired or denied Google access never exposes raw diagnostic and does not request again by itself',async t=>{
 let status=401,prompts=0;
 t.mock.method(globalThis,'fetch',async()=>({status,ok:false,json:async()=>({error:{message:'do not print secret or email'}})}));
 const options={getOAuthToken:async()=>{prompts++;return 'mock-token';}};
 await assert.rejects(accountCall(owner,{action:'list'},fixture({}).D,{},options),e=>e.code==='accounts/reauth'&&/истёк/.test(accountErrorMessage(e)));
 status=403;await assert.rejects(accountCall(owner,{action:'list'},fixture({}).D,{},options),e=>e.code==='accounts/google-denied'&&!/secret|email/.test(accountErrorMessage(e)));
 assert.equal(prompts,2);
});
test('delete uses confirmed UID exactly via existing server only; front ends retain confirmation',async t=>{
 const h=fixture({result:{uid:sample.uid,deleted:true}});let prompts=0;
 t.mock.method(globalThis,'fetch',async()=>{throw Error('unexpected OAuth');});
 const r=await accountCall(owner,{action:'delete',uid:sample.uid,confirmUid:sample.uid},h.D,{},{getOAuthToken:async()=>{prompts++;return 'mock';}});
 assert.equal(r.deleted,true);assert.equal(prompts,0);assert.deepEqual(h.state().job.data,{action:'delete',uid:sample.uid,confirmUid:sample.uid});
 const native=readFileSync(new URL('../src/renderer/components/AccountManager.tsx',import.meta.url),'utf8'),web=readFileSync(new URL('../web/assets/chat-tc2.js',import.meta.url),'utf8'),ui=web.slice(web.indexOf('function TcAccounts()'),web.indexOf('function TcSettings('));
 for(const source of [native,ui]){assert.match(source,/Загрузить аккаунты/);assert.doesNotMatch(source,/Загрузить через Google/);assert.match(source,/УДАЛИТЬ/);assert.match(source,/confirmUid:target.uid/);}
 assert.doesNotMatch(native,/reauthenticateWithPopup|GoogleAuthProvider/);
 assert.match(ui,/fallback&&!busy/);assert.match(ui,/load\(false,true\)/);
});
