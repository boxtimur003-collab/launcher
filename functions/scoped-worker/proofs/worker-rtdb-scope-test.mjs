import {createMockUserToken} from '@firebase/util';
import assert from 'node:assert/strict';
const host=process.env.FIREBASE_DATABASE_EMULATOR_HOST;
if(host!=='127.0.0.1:9009')throw Error('Use demo-only localhost worker scope emulator');
const ns='demo-timor-worker-scope-default-rtdb',project='demo-timor-worker-scope';
const uid='timor-worker-v1',ownerUid='synthetic-owner',target='synthetic-target',other='synthetic-other';
const token=(sub,extra={})=>createMockUserToken({sub,email:sub+'@example.invalid',email_verified:true,firebase:{sign_in_provider:'password'},...extra},project);
const worker=token(uid,{timorWorker:true,workerOwnerUid:ownerUid}),missingClaim=token(uid),wrongUid=token('fake-worker',{timorWorker:true,workerOwnerUid:ownerUid}),owner=token(ownerUid,{email:'boxtimur003@gmail.com'}),ordinary=token(target);
let checks=0;
async function request(t,path,method='GET',value){
 const url=new URL('http://'+host+'/'+path+'.json');url.searchParams.set('ns',ns);
 if(t!=='owner')url.searchParams.set('auth',t);
 const res=await fetch(url,{method,signal:AbortSignal.timeout(6000),
 headers:{...(t==='owner'?{Authorization:'Bearer owner'}:{}),...(method==='GET'?{}:{'Content-Type':'application/json'})},
 ...(method==='GET'?{}:{body:JSON.stringify(value)})});
 if(!res.ok)throw Error(res.status===401||res.status===403?'PERMISSION_DENIED':('Emulator request failed: '+res.status));
 return res.json();
}
const admin=(path,value)=>request('owner',path,'PUT',value),get=(t,p)=>request(t,p),set=(t,p,v)=>request(t,p,'PUT',v),del=(t,p)=>set(t,p,null),patch=(t,v)=>request(t,'','PATCH',v);
const yes=async(p)=>{await p;checks++},no=async(p)=>{await assert.rejects(p,/PERMISSION_DENIED/i);checks++};
const now=Date.now(),sid='a'.repeat(32),freshSid='b'.repeat(32),jobId='c'.repeat(32),coarse=at=>({name:'synthetic',at,foreground:true,platform:'Windows',browser:'—',surface:'app',mic:'unknown',cam:'prompt'});
await admin('',{
 gate:{on:false,pin:'synthetic-pin'},status:{[target]:{state:'online'},[other]:{state:'online'}},allow:{[target]:{[other]:true}},
 watchInvites:{[ownerUid]:{room1:'synthetic'},[target]:{room1:'synthetic'}},watchTickets:{room1:{[target]:'a'.repeat(32),[other]:'b'.repeat(32)}},
 watch:{room1:{owner:ownerUid,members:{[target]:true,[other]:true},voice:{[target]:{x:1}},sig:{[target]:{s:{from:other}}},castSig:{[target]:{s:{from:other}}},requests:{[target]:true}}},
 owner:{titles:{[target]:'synthetic'}},cinemaLibrary:{fixture:'sensitive-fixture'},cinemaMediaSecrets:{owner:'secret-fixture'},
 diagSessions:{[target]:{[sid]:coarse(now-300001),[freshSid]:coarse(now)}},diagAskSessions:{[target]:{[sid]:{at:now-120001}}},
 lastActive:{[target]:now-604800001,[other]:now},diag:{[target]:{ua:'do-not-read'}},diagAsk:{[target]:{at:now}},
 messages:{fictional:{x:{text:'private synthetic'}}},cinemaJobs:{[other]:{[jobId]:{at:now,payload:'{}'}}}
});
for(const path of ['', 'gate/pin','status/'+other,'owner','cinemaLibrary','cinemaMediaSecrets/owner','watch/room1','watchTickets','messages','diag','diagAsk','cinemaJobs/'+other])
 await no(get(worker,path));
await no(get(missingClaim,'diagSessions'));await no(get(wrongUid,'diagSessions'));await no(get(missingClaim,'owner'));
await no(get(wrongUid,'owner'));await no(set(missingClaim,'diagRollout',{schema:1,enabled:true,until:Date.now()+150000}));
await no(set(wrongUid,'diagRollout',{schema:1,enabled:true,until:Date.now()+150000}));
await no(set(owner,'diagRollout',{schema:1,enabled:true,until:Date.now()+150000}));
await no(set(worker,'gate/pin','unauthorized'));await no(set(worker,'cinemaMediaSecrets/owner','unauthorized'));
await no(set(worker,'status/'+other,{state:'online'}));await no(del(worker,'status/'+other));
await no(del(worker,'watchTickets/room1/'+other));await no(set(worker,'deletedAccounts/'+ownerUid,true));await no(set(worker,'deletedAccounts/'+uid,true));
await yes(get(ordinary,'status/'+target));await yes(get(owner,'cinemaLibrary'));
// Owner-only job production and worker claim cannot alter payload.
const job='cinemaJobs/'+ownerUid+'/'+jobId,reply='cinemaReplies/'+ownerUid+'/'+jobId,jobRow={at:Date.now(),payload:JSON.stringify({action:'delete',uid:target,confirmUid:target})};
await yes(set(owner,job,jobRow));await no(set(worker,'cinemaJobs/'+ownerUid+'/'+ 'd'.repeat(32),jobRow));
await yes(get(worker,'cinemaJobs/'+ownerUid));
await no(set(worker,job,{...jobRow,payload:'forged',claimed:Date.now()}));
await yes(set(worker,job,{...jobRow,claimed:Date.now()}));
await yes(patch(worker,{[job]:null,[reply]:{at:Date.now(),body:'{"result":true}'}}));
await yes(get(owner,reply));await no(set(worker,reply,{at:Date.now(),body:'overwrite'}));
await no(set(worker,'cinemaReplies/'+other+'/'+jobId,{at:Date.now(),body:'forged'}));
// Coarse diagnostic lease creation, stale deletion, no writes or fresh deletion.
await yes(get(worker,'diagSessions'));await yes(get(worker,'diagAskSessions'));await yes(get(worker,'lastActive'));
await no(set(worker,'diagRollout',true));await no(set(worker,'diagRollout',{schema:1,enabled:true,until:Date.now()+600000}));
await yes(set(worker,'diagRollout',{schema:1,enabled:true,until:Date.now()+150000}));
await yes(get(owner,'diagSessions'));await no(set(worker,'diagSessions/'+target+'/'+freshSid,coarse(Date.now())));
await no(del(worker,'diagSessions/'+target+'/'+freshSid));await yes(del(worker,'diagSessions/'+target+'/'+sid));
await yes(del(worker,'diagAskSessions/'+target+'/'+sid));await yes(del(worker,'lastActive/'+target));
await no(del(worker,'lastActive/'+other));
await yes(del(worker,'diag'));await yes(del(worker,'diagAsk'));
await no(get(worker,'watchInvites/'+target));await yes(get(worker,'watchInvites/'+ownerUid));
// Tombstone is set before delete-only cleanup and only for nonprotected accounts.
await yes(set(worker,'deletedAccounts/'+target,true));await no(set(worker,'deletedAccounts/'+target,false));
await yes(get(worker,'watchInvites/'+target));
const cleanup={['watchInvites/'+target]:null,['gate/ok/'+target]:null,['status/'+target]:null,['allow/'+target]:null,['owner/titles/'+target]:null,
 ['watchTickets/room1/'+target]:null,['watch/room1/members/'+target]:null,['watch/room1/voice/'+target]:null,['watch/room1/sig/'+target]:null,['watch/room1/castSig/'+target]:null,['watch/room1/requests/'+target]:null,['diagSessions/'+target]:null,['diagAskSessions/'+target]:null,['lastActive/'+target]:null};
await yes(patch(worker,cleanup));await no(get(ordinary,'status/'+target));await no(del(worker,'watchTickets/room1/'+other));
await no(del(worker,'deletedAccounts/'+target));await yes(del(worker,'diagRollout'));await no(get(owner,'diagSessions'));
console.log('Passed '+checks+' worker scope assertions (demo only)');
