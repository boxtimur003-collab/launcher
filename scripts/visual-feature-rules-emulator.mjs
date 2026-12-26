/** Isolated demo RTDB only: public flags, strict Google-owner-only bool leaf writes, no unrelated ACL change. */
import {createMockUserToken} from '@firebase/util';
import assert from 'node:assert/strict';
const host=process.env.FIREBASE_DATABASE_EMULATOR_HOST;
if(host!=='127.0.0.1:9008')throw Error('Requires isolated localhost rules emulator.');
const project='demo-timor-visuals',ns=project+'-default-rtdb';
const identity=(sub,email,verified=true,provider='google.com',extra={})=>createMockUserToken({sub,email,email_verified:verified,firebase:{sign_in_provider:provider},...extra},project);
const owner=identity('synthetic-owner','boxtimur003@gmail.com'),member=identity('synthetic-member','member@example.invalid'),unverified=identity('synthetic-unverified','boxtimur003@gmail.com',false),deleted=identity('synthetic-deleted','boxtimur003@gmail.com'),password=identity('synthetic-owner','boxtimur003@gmail.com',true,'password'),workerClaim=identity('synthetic-owner','boxtimur003@gmail.com',true,'google.com',{timorWorker:true}),workerUid=identity('timor-worker-v1','boxtimur003@gmail.com');
async function call(token,path,method='GET',value){
 const url=new URL('http://'+host+'/'+path+'.json');url.searchParams.set('ns',ns);if(token&&token!=='owner')url.searchParams.set('auth',token);
 const r=await fetch(url,{method,signal:AbortSignal.timeout(6000),headers:{...(token==='owner'?{Authorization:'Bearer owner'}:{}),...(method==='GET'?{}:{'Content-Type':'application/json'})},...(method==='GET'?{}:{body:JSON.stringify(value)})});
 if(!r.ok)throw Error(r.status===401||r.status===403?'PERMISSION_DENIED':String(r.status));return r.json();
}
const parent='visualFeatures';let n=0;
const yes=async(p,expected)=>{assert.deepEqual(await p,expected);n++;};const no=async(p)=>{await assert.rejects(p,/PERMISSION_DENIED/);n++;};
await call('owner','', 'PUT', {deletedAccounts:{'synthetic-deleted':true}});
await no(call(null,parent));await no(call(member,parent));await no(call(owner,parent));
for(const key of ['holidayGarland','servicePreview']){const path=parent+'/'+key;
 await yes(call(owner,path,'PUT',false),false);await yes(call(null,path),false);await yes(call(member,path),false);
 for(const actor of [null,member,unverified,deleted,password,workerClaim,workerUid])await no(call(actor,path,'PUT',true));
 for(const value of [null,'false',1,{},[]])await no(call(owner,path,'PUT',value));
 await yes(call(owner,path,'PUT',true),true);
}
await no(call(null,parent));await no(call(member,parent));await no(call(owner,parent));
await call('owner',parent+'/syntheticPrivateFixture','PUT','not public');
await no(call(null,parent+'/syntheticPrivateFixture'));await no(call(member,parent+'/syntheticPrivateFixture'));
await no(call(owner,parent,'PUT',{holidayGarland:false,servicePreview:false,secret:true}));
await no(call(owner,parent+'/other','PUT',true));await no(call(owner,parent,'PUT',null));
await no(call(null,'deletedAccounts'));await no(call(member,'deletedAccounts'));await no(call(member,''));
console.log(`PASS ${n} isolated visual-feature ACL assertions`);
