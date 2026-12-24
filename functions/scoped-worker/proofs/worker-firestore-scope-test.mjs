import {createMockUserToken} from '@firebase/util';
import assert from 'node:assert/strict';
const host=process.env.FIRESTORE_EMULATOR_HOST;if(host!=='127.0.0.1:8089')throw Error('Use demo-only localhost Firestore emulator');
const project='demo-timor-worker-scope',uid='timor-worker-v1',ownerUid='synthetic-owner',target='synthetic-target',other='synthetic-other';
const root='projects/'+project+'/databases/(default)/documents',origin='http://'+host+'/v1/'+root;
const token=(sub,extra={})=>createMockUserToken({sub,email:sub+'@example.invalid',email_verified:true,firebase:{sign_in_provider:'password'},...extra},project);
const worker=token(uid,{timorWorker:true,workerOwnerUid:ownerUid}),missing=token(uid),wrong=token('fake-worker',{timorWorker:true,workerOwnerUid:ownerUid}),owner=token(ownerUid,{email:'boxtimur003@gmail.com'}),ordinary=token(target);
let checks=0;
const fields=o=>Object.fromEntries(Object.entries(o).map(([k,v])=>[k,typeof v==='boolean'?{booleanValue:v}:{stringValue:v}]));
async function request(t,path,method='GET',value){
 const res=await fetch(origin+path,{method,signal:AbortSignal.timeout(6000),headers:{Authorization:'Bearer '+t,...(value?{'Content-Type':'application/json'}:{})},...(value?{body:JSON.stringify(value)}:{})});
 if(!res.ok)throw Error(res.status===401||res.status===403?'PERMISSION_DENIED':('Emulator request failed: '+res.status));
 return res.status===204?null:res.json();
}
const get=(t,path)=>request(t,'/'+path),put=(t,path,v)=>request(t,'/'+path,'PATCH',{fields:fields(v)}),del=(t,path)=>request(t,'/'+path,'DELETE');
const stamp=(t,path,by)=>request(t,':commit','POST',{writes:[{update:{name:root+'/'+path,fields:fields({by})},updateTransforms:[{fieldPath:'at',setToServerValue:'REQUEST_TIME'}]}]});
const yes=async p=>{await p;checks++},no=async p=>{await assert.rejects(p,/PERMISSION_DENIED/);checks++};
for(const [path,v] of [['users/'+target,{name:'Synthetic',lower:'synthetic'}],['users/'+other,{name:'Other',lower:'other'}],['usernames/synthetic',{uid:target}],['usernames/other',{uid:other}],['gateOk/'+target,{pin:'fixture'}],['gate/main',{on:false,pin:'fixture'}],['config/turn',{username:'private-fixture',credential:'private-fixture'}],['messages/fixture',{text:'private fixture'}]])
 await put('owner',path,v);
await yes(get(ordinary,'users/'+target));await yes(get(owner,'config/turn'));
await yes(get(worker,'users/'+target));await yes(get(worker,'usernames/synthetic'));await no(get(worker,'users'));
for(const path of ['config/turn','gate/main','messages/fixture','gateOk/'+target])await no(get(worker,path));
await no(get(missing,'users/'+target));await no(get(wrong,'users/'+target));await no(get(missing,'config/turn'));await no(get(wrong,'config/turn'));
await no(put(worker,'users/'+target,{name:'forged',lower:'forged'}));await no(put(worker,'config/turn',{credential:'forged'}));
await no(del(worker,'users/'+target));await no(del(worker,'usernames/synthetic'));await no(del(worker,'gateOk/'+target));
await no(stamp(worker,'deletedAccounts/'+ownerUid,ownerUid));await no(stamp(worker,'deletedAccounts/'+uid,ownerUid));await no(stamp(worker,'deletedAccounts/'+target,other));
await yes(stamp(worker,'deletedAccounts/'+target,ownerUid));await no(get(ordinary,'users/'+target));
await no(del(worker,'users/'+other));await no(del(worker,'usernames/other'));
await yes(del(worker,'usernames/synthetic'));await yes(del(worker,'gateOk/'+target));await yes(del(worker,'users/'+target));await no(del(worker,'deletedAccounts/'+target));
console.log('Passed '+checks+' Firestore worker scope assertions (demo only)');
