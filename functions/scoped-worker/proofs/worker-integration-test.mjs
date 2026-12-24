/** Three local demo emulators only. No live credentials or provider search. */
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {initializeApp,deleteApp} from 'firebase-admin/app';
import {getAuth} from 'firebase-admin/auth';
import firebase from 'firebase/compat/app';
import 'firebase/compat/auth';
import 'firebase/compat/database';
import {DEMO_PROJECT,DEMO_HOSTS,checkDemoEnvironment,connectScopedClient} from '../scoped-auth.mjs';
import {scopedAccountActions} from '../actions.mjs';
import {startScopedQueue,staleUpdate} from '../queue.mjs';
import policy from '../../account-policy.cjs';
checkDemoEnvironment();
const ownerUid='synthetic-owner',uid=policy.WORKER_UID,target='synthetic-target',other='synthetic-other';
const config={projectId:DEMO_PROJECT,apiKey:'demo-api-key',authDomain:DEMO_PROJECT+'.firebaseapp.com',databaseURL:'https://'+DEMO_PROJECT+'-default-rtdb.firebaseio.com'};
const credential=()=>randomBytes(18).toString('hex'),ownerPassword=credential(),workerPassword=credential();
const adminApp=initializeApp({projectId:DEMO_PROJECT,databaseURL:config.databaseURL},'demo-scoped-fixture');
const auth=getAuth(adminApp);
// Fixture-only privileged REST adapter. All actual worker reads and writes
// below still go through its regular authenticated Firebase client SDK.
const snapshot=v=>({exists:()=>v!==null,val:()=>v});
async function fixtureRequest(url,method='GET',body){
 const res=await fetch(url,{method,signal:AbortSignal.timeout(8000),redirect:'error',
  headers:{Authorization:'Bearer owner',...(body!==undefined?{'Content-Type':'application/json'}:{})},
  ...(body!==undefined?{body:JSON.stringify(body)}:{})});
 if(res.status===404&&method==='GET')return null;
 if(!res.ok)throw Error('Local fixture request failed: '+res.status);
 return res.status===204?null:res.json();
}
const adminDb={ref(path=''){
 const url=new URL('http://'+DEMO_HOSTS.database+'/'+path+'.json');url.searchParams.set('ns',DEMO_PROJECT+'-default-rtdb');
 return {set:v=>fixtureRequest(url,'PUT',v),get:async()=>snapshot(await fixtureRequest(url))};
}};
const adminFs={doc(path){
 const url='http://'+DEMO_HOSTS.firestore+'/v1/projects/'+DEMO_PROJECT+'/databases/(default)/documents/'+path;
 return {set:v=>fixtureRequest(url,'PATCH',{fields:Object.fromEntries(Object.entries(v).map(([k,x])=>[k,{stringValue:x}]))}),
  get:async()=>({exists:(await fixtureRequest(url))!==null})};
}};
let stage='startup';
const mark=s=>{stage=s;console.log('Demo stage: '+stage);};
const watchdog=setTimeout(()=>{console.error('Demo stage timed out: '+stage);process.exit(1);},150000);
let client,ownerClient,queue,checks=0;
const ok=x=>{assert.ok(x);checks++;},eq=(x,y)=>{assert.deepEqual(x,y);checks++;};
const denied=async p=>{await assert.rejects(p);checks++;};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function until(fn,timeout=14000){
 const end=Date.now()+timeout;
 while(Date.now()<end){const v=await fn();if(v)return v;await sleep(100);}
 throw Error('Demo assertion timed out');
}
try{
 mark('Auth fixtures');
 const ownerRecord=await auth.createUser({uid:ownerUid,email:policy.OWNER,emailVerified:true,password:ownerPassword});
 await auth.createUser({uid,email:'demo-worker@example.invalid',emailVerified:true,password:workerPassword});
 await auth.setCustomUserClaims(uid,{timorWorker:true,workerOwnerUid:ownerUid});
 await auth.createUser({uid:target,email:'demo-target@example.invalid',password:credential()});
 await auth.createUser({uid:other,email:'demo-other@example.invalid',password:credential()});
 await auth.createUser({uid:'synthetic-imposter',email:'demo-imposter@example.invalid',password:credential()});
 await auth.setCustomUserClaims('synthetic-imposter',{timorWorker:true,workerOwnerUid:ownerUid});
 const now=Date.now(),sid='a'.repeat(32),fresh='b'.repeat(32);
 const coarse=at=>({name:'synthetic',at,foreground:true,platform:'Windows',browser:'—',surface:'app',mic:'unknown',cam:'prompt'});
 mark('RTDB fixture seed');
 await adminDb.ref().set({
  gate:{on:false,pin:'demo-pin',ok:{[target]:'demo-pin'}},status:{[target]:{state:'online'},[other]:{state:'online'}},allow:{[target]:{[other]:true}},
  watchInvites:{[ownerUid]:{room1:'fixture',room2:'fixture'},[target]:{room1:'fixture'}},
  watchTickets:{room1:{[target]:'a'.repeat(32),[other]:'b'.repeat(32)},room2:{[target]:'c'.repeat(32)}},
  watch:{room1:{owner:ownerUid,members:{[target]:true,[other]:true},voice:{[target]:{x:1}},sig:{[target]:{s:{from:other}}},castSig:{[target]:{s:{from:other}}},requests:{[target]:true}},
         room2:{owner:ownerUid,members:{[target]:true},requests:{[target]:true}}},
  owner:{titles:{[target]:'demo'}},diagSessions:{[target]:{[sid]:coarse(now-300001),[fresh]:coarse(now)}},
  diagAskSessions:{[target]:{[sid]:{at:now-120001}}},lastActive:{[target]:now-604800001,[other]:now},
  diag:{[other]:{ua:'synthetic raw purge only'}},diagAsk:{[other]:{at:now}},messages:{fixture:{x:{text:'must preserve'}}}
 });
 mark('Firestore fixture seed');
 await Promise.all([adminFs.doc('users/'+target).set({name:'Synthetic',lower:'synthetic'}),adminFs.doc('usernames/synthetic').set({uid:target}),
  adminFs.doc('users/'+other).set({name:'Other',lower:'other'}),adminFs.doc('usernames/other').set({uid:other}),
  adminFs.doc('gateOk/'+target).set({pin:'demo'}),adminFs.doc('config/turn').set({credential:'synthetic fixture'}),
  adminFs.doc('chats/fixture/messages/kept').set({text:'must preserve'})]);
 mark('Scoped worker client connection');
 client=await connectScopedClient({adminAuth:auth,pinnedOwner:ownerUid,credentials:{email:'demo-worker@example.invalid',password:workerPassword},demo:true,config});
 eq((await client.verify()).uid,ownerUid);
 for(const path of ['', 'watchTickets','watch/room1','diag','diagAsk','messages','gate/pin','cinemaJobs/'+other])
  await denied((path ? client.db.ref(path) : client.db.ref()).get());
 for(const path of ['config/turn','gateOk/'+target,'chats/fixture/messages/kept'])await denied(client.fs.doc(path).get({source:'server'}));
 await denied(client.fs.collection('users').get({source:'server'}));
 await denied(client.db.ref('deletedAccounts/'+ownerUid).set(true));await denied(client.db.ref('deletedAccounts/'+uid).set(true));
 mark('Owner client and denial checks');
 // Standard ordinary owner account creates jobs through exact rule, not Admin data API.
 ownerClient=firebase.initializeApp(config,'demo-owner-client');
 ownerClient.auth().useEmulator('http://'+DEMO_HOSTS.auth,{disableWarnings:true});
 ownerClient.database().useEmulator('127.0.0.1',9009);
 await ownerClient.auth().setPersistence(firebase.auth.Auth.Persistence.NONE);
 await ownerClient.auth().signInWithEmailAndPassword(ownerRecord.email,ownerPassword);
 const ownerDb=ownerClient.database();
 const actions=scopedAccountActions({...client,adminAuth:auth,pinnedOwner:ownerUid,roomIndexVerified:true});
 const unverified=scopedAccountActions({...client,adminAuth:auth,pinnedOwner:ownerUid,roomIndexVerified:false});
 await denied(unverified({action:'delete',uid:target,confirmUid:target}));
 eq((await adminDb.ref('deletedAccounts/'+target).get()).exists(),false);
 const disabledJob='d'.repeat(32);
 await adminDb.ref('cinemaJobs/'+other+'/'+disabledJob).set({at:Date.now(),payload:JSON.stringify({action:'list'})});
 let fakeSearch=0,fatal=false;
 mark('Worker queue and lease');
 queue=startScopedQueue({...client,pinnedOwner:ownerUid,accounts:actions,search:async()=>{fakeSearch++;return ['synthetic-only'];},accountsEnabled:true,diagnosticsEnabled:true,report:()=>{},onFatal:()=>{fatal=true;}});
 await until(async()=> (await adminDb.ref('diagRollout').get()).val()?.schema===1);
 eq((await adminDb.ref('diagSessions/'+target+'/'+sid).get()).exists(),false);eq((await adminDb.ref('diagSessions/'+target+'/'+fresh).get()).exists(),true);
 eq((await adminDb.ref('diag').get()).exists(),false);eq((await adminDb.ref('diagAsk').get()).exists(),false);
 mark('Cold-cache CAS');
 // Real transaction with initially cold cache; a fresh replacement must survive.
 const staleId='e'.repeat(32),freshId='f'.repeat(32);
 const stalePath='cinemaReplies/'+ownerUid+'/'+staleId,freshPath='cinemaReplies/'+ownerUid+'/'+freshId;
 await adminDb.ref(stalePath).set({at:Date.now()-130000,body:'old'});
 await adminDb.ref(freshPath).set({at:Date.now()-130000,body:'old'});
 await client.db.ref('cinemaReplies/'+ownerUid).get();
 await adminDb.ref(freshPath).set({at:Date.now(),body:'fresh'});
 await client.db.ref(stalePath).transaction(staleUpdate(Date.now()),undefined,false);
 await client.db.ref(freshPath).transaction(staleUpdate(Date.now()),undefined,false);
 eq((await adminDb.ref(stalePath).get()).exists(),false);eq((await adminDb.ref(freshPath).get()).val().body,'fresh');
 async function request(data){
  const id=randomBytes(16).toString('hex'),path='cinemaJobs/'+ownerUid+'/'+id,reply='cinemaReplies/'+ownerUid+'/'+id;
  await ownerDb.ref(path).set({at:Date.now(),payload:JSON.stringify(data)});
  const result=await until(async()=>{const v=(await adminDb.ref(reply).get()).val();return v?.body&&JSON.parse(v.body);});
  eq((await adminDb.ref(path).get()).exists(),false);return result;
 }
 mark('Account list and deletion');
 const list=await request({action:'list'});ok(list.result?.accounts?.some(u=>u.uid===target));
 ok(list.result.accounts.every(u=>u.uid!==uid&&u.uid!=='synthetic-imposter'));
 ok(list.result.accounts.find(u=>u.uid===ownerUid).protected);
 for(const req of [{uid:ownerUid,confirmUid:ownerUid},{uid,confirmUid:uid},{uid:target,confirmUid:other}]){
  ok((await request({action:'delete',...req})).error);
 }
 ok((await auth.getUser(uid)).uid===uid);ok((await auth.getUser(ownerUid)).uid===ownerUid);
 eq((await request({action:'search',source:'vk',q:'demo'})).result,['synthetic-only']);eq(fakeSearch,1);
 eq((await request({action:'delete',uid:target,confirmUid:target})).result,{deleted:true,uid:target});
 await denied(auth.getUser(target));eq((await adminDb.ref('deletedAccounts/'+target).get()).val(),true);eq((await adminFs.doc('deletedAccounts/'+target).get()).exists,true);
 for(const path of ['watchTickets/room1/'+target,'watchTickets/room2/'+target,'watch/room1/members/'+target,'watch/room1/castSig/'+target,'watch/room2/requests/'+target,'status/'+target,'diagSessions/'+target])eq((await adminDb.ref(path).get()).exists(),false);
 eq((await adminDb.ref('watchTickets/room1/'+other).get()).exists(),true);eq((await adminDb.ref('messages/fixture/x').get()).exists(),true);
 eq((await adminFs.doc('users/'+target).get()).exists,false);eq((await adminFs.doc('usernames/synthetic').get()).exists,false);
 eq((await adminFs.doc('users/'+other).get()).exists,true);eq((await adminFs.doc('chats/fixture/messages/kept').get()).exists,true);
 eq((await adminDb.ref('cinemaJobs/'+other+'/'+disabledJob).get()).exists(),true);
 mark('Revocation and lease stop');
 // Wrong pinned claim is refused by both runtime and rules; no fresh lease after revocation.
 const oldLease=(await adminDb.ref('diagRollout').get()).val()?.until;
 await sleep(1100);await auth.revokeRefreshTokens(uid);
 let revokeDenied=false;try{await client.verify();}catch{revokeDenied=true;}
 ok(revokeDenied);
 eq(await queue.runMaintenance(),false);
 ok(fatal);
 const lease=(await adminDb.ref('diagRollout').get()).val();
 ok(!lease||lease.until===oldLease); // if token has already expired, existing lease expires on its own
 console.log('Passed '+checks+' actual scoped worker integration assertions (local demo only)');
}finally{
 await queue?.stop();await client?.close().catch(()=>{});
 if(ownerClient){await ownerClient.auth().signOut().catch(()=>{});await ownerClient.delete().catch(()=>{});}
 await deleteApp(adminApp).catch(()=>{});clearTimeout(watchdog);
}
