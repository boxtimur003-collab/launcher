/** Run ONLY in the Firebase database emulator (synthetic identities). */
import {createMockUserToken} from '@firebase/util';
import assert from 'node:assert/strict';
const host=process.env.FIREBASE_DATABASE_EMULATOR_HOST;
if(host!=='127.0.0.1:9008')throw Error('Requires isolated localhost diagnostic rules emulator.');
const ns='demo-timor-diagnostics-default-rtdb';
let checks=0;
function client(name,email,verified=true){
 return createMockUserToken({sub:name,email,email_verified:verified,firebase:{sign_in_provider:'password'}},'demo-timor-diagnostics');
}
async function request(token,path,method='GET',value){
 const url=new URL('http://'+host+'/'+path+'.json');url.searchParams.set('ns',ns);
 if(token!=='owner')url.searchParams.set('auth',token);
 const res=await fetch(url,{method,signal:AbortSignal.timeout(6000),
 headers:{...(token==='owner'?{Authorization:'Bearer owner'}:{}),...(method==='GET'?{}:{'Content-Type':'application/json'})},
 ...(method==='GET'?{}:{body:JSON.stringify(value)})});
 if(!res.ok)throw Error(res.status===401||res.status===403?'PERMISSION_DENIED':('Emulator request failed: '+res.status));
 return res.json();
}
const admin=(path,value)=>request('owner',path,'PUT',value);
const ref=(token,path)=>({token,path});
const get=r=>request(r.token,r.path);
const set=(r,v)=>request(r.token,r.path,'PUT',v);
const remove=r=>set(r,null);
const serverTimestamp=()=>({'.sv':'timestamp'});
async function yes(p){await p;checks++;}
async function no(p){await assert.rejects(p,/PERMISSION_DENIED/i);checks++;}
const owner=client('synthetic-owner','boxtimur003@gmail.com'),user=client('synthetic-user','student@example.invalid'),foreign=client('synthetic-foreign','other@example.invalid'),unverifiedOwner=client('synthetic-unverified','boxtimur003@gmail.com',false);
const sid='a'.repeat(32),otherSid='b'.repeat(32),row=()=>({name:'Synthetic',at:serverTimestamp(),foreground:true,platform:'Windows',browser:'—',surface:'app',mic:'unknown',cam:'prompt'});
const p='diagSessions/synthetic-user/'+sid,ask='diagAskSessions/synthetic-user/'+sid;
try{
 await admin('',{});
 await no(set(ref(owner,'diagRollout'),{schema:1,enabled:true,until:Date.now()+150000}));
 await no(set(ref(user,'diagRollout'),true));
 await yes(get(ref(user,'diagRollout')));
 await no(set(ref(user,p),row()));
 await no(get(ref(owner,'diagSessions')));
 await admin('diagRollout',true);
 await no(set(ref(user,p),row()));
 await admin('diagRollout',{schema:1,enabled:true,until:Date.now()+200000});
 await no(set(ref(user,p),row()));
 await admin('diagRollout',{schema:1,enabled:true,until:Date.now()+150000});
 await yes(set(ref(user,p),row()));
 await yes(get(ref(user,p)));
 await yes(get(ref(owner,'diagSessions')));
 await no(get(ref(foreign,p)));
 await no(get(ref(unverifiedOwner,'diagSessions')));
 await no(set(ref(foreign,p),row()));
 await no(set(ref(owner,p),row()));
 await no(set(ref(user,'diagSessions/synthetic-user/invalid'),row()));
 await no(set(ref(user,p),{...row(),ua:'unapproved'}));
 await no(set(ref(user,ask),{at:serverTimestamp()}));
 await yes(set(ref(owner,ask),{at:serverTimestamp()}));
 await yes(get(ref(user,ask)));
 await no(get(ref(foreign,ask)));
 await yes(remove(ref(user,ask)));
 await admin('diagSessions/synthetic-user/'+otherSid,{...row(),at:Date.now()-120001});
 await no(set(ref(owner,'diagAskSessions/synthetic-user/'+otherSid),{at:serverTimestamp()}));
 await yes(set(ref(user,'lastActive/synthetic-user'),serverTimestamp()));
 await no(get(ref(foreign,'lastActive/synthetic-user')));
 await admin('allow/synthetic-user/synthetic-foreign',true);
 await yes(get(ref(foreign,'lastActive/synthetic-user')));
 await no(set(ref(user,'diag/synthetic-user'),{at:serverTimestamp(),mic:'unknown',cam:'unknown'}));
 await no(get(ref(owner,'diag')));
 await no(set(ref(owner,'diagAsk/synthetic-user'),{at:serverTimestamp()}));
 await admin('deletedAccounts/synthetic-user',true);
 await no(set(ref(user,p),row()));
 await no(get(ref(user,p)));
 await no(set(ref(owner,ask),{at:serverTimestamp()}));
 await admin('deletedAccounts/synthetic-user',null);
 await admin('diagRollout',{schema:1,enabled:true,until:Date.now()-1});
 await no(set(ref(user,p),row()));
 await no(get(ref(owner,'diagSessions')));
 await no(set(ref(user,'lastActive/synthetic-user'),serverTimestamp()));
 await yes(remove(ref(user,p)));
 await yes(remove(ref(user,'lastActive/synthetic-user')));
 console.log(`Passed ${checks} isolated diagnostic RTDB rule assertions.`);
}finally{ /* demo emulator is discarded by emulators:exec */ }
