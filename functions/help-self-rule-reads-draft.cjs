'use strict';
/** Demo-only rule-backed reads. No server Admin credential, no query/list or
 * arbitrary peer-marker read. The verified actor UID is derived upstream.
 * RTDB's documented ID-token auth query is synthetic loopback only here. */
const SELF_RULE_PORTS_READY=false;
const deny=()=>Error('Self rule read denied');
const uid=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(x);
const scopeOK=s=>s&&Object.keys(s).sort().join(',')===['request','generation','hostUid','hostDevice','helperUid','helperDevice','target'].sort().join(',')&&[s.request,s.generation,s.hostUid,s.hostDevice,s.helperUid,s.helperDevice].every(uid)&&s.target==='launcher-window'&&s.hostUid!==s.helperUid;
async function json(response){if(response.redirected||!/^application\/json(?:;|$)/i.test(response.headers.get('content-type')??''))throw deny();const reader=response.body?.getReader();if(!reader)throw deny();let size=0;const chunks=[];try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>32768)throw deny();chunks.push(value);}}finally{void reader.cancel().catch(()=>{});reader.releaseLock();}return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks)));}
function createDemoSelfRuleReads({project,firestoreHost,rtdbHost}){
 if(project!=='demo-own-guidance-dual-self'||firestoreHost!=='127.0.0.1:8099'||rtdbHost!=='127.0.0.1:9039'||process.env.FIREBASE_AUTH_EMULATOR_HOST!=='127.0.0.1:9199'||process.env.FIRESTORE_EMULATOR_HOST!==firestoreHost||process.env.FIREBASE_DATABASE_EMULATOR_HOST!==rtdbHost)throw deny();
 const namespace=project+'-default-rtdb',fsPrefix='projects/'+project+'/databases/(default)/documents/';
 const validToken=t=>typeof t==='string'&&t.length<=8192&&/^[A-Za-z0-9_.-]+$/.test(t);
 async function fs(path,token,signal){if(!validToken(token)||signal?.aborted)throw deny();const r=await fetch('http://'+firestoreHost+'/v1/'+fsPrefix+path,{method:'GET',headers:{Authorization:'Bearer '+token},redirect:'error',cache:'no-store',signal});return{status:r.status,body:await json(r)};}
 async function rt(path,token,signal){try{if(!validToken(token)||signal?.aborted)throw deny();const url=new URL('http://'+rtdbHost+'/'+path+'.json');url.searchParams.set('ns',namespace);url.searchParams.set('auth',token);const r=await fetch(url,{method:'GET',redirect:'error',cache:'no-store',signal});return{status:r.status,body:await json(r)};}catch{throw deny();}}
 async function readSelfMarkers({uid:actor,token,signal}){
  if(!uid(actor))throw deny();const path='deletedAccounts/'+actor,[f,r]=await Promise.all([fs(path,token,signal),rt(path,token,signal)]);
  let firestore;if(f.status===404&&f.body?.error?.status==='NOT_FOUND'&&f.body.error.code===404)firestore=false;else if(f.status===200&&f.body?.name===fsPrefix+path)firestore=true;else throw deny();
  if(r.status!==200||signal?.aborted)throw deny();
  return Object.freeze({firestore,rtdb:r.body!==null});
 }
 async function readSelfFriendship({uid:actor,scope,token,signal}){
  if(!uid(actor)||!scopeOK(scope)||![scope.hostUid,scope.helperUid].includes(actor))throw deny();const users=[scope.hostUid,scope.helperUid].sort(),path='friendships/'+users.join('_');
  const [f,r]=await Promise.all([fs(path,token,signal),rt('gate/probe',token,signal)]);
  if(f.status!==200||f.body?.name!==fsPrefix+path||r.status!==200||signal?.aborted)throw deny();
  const actual=f.body.fields?.users?.arrayValue?.values;if(!Array.isArray(actual)||actual.length!==2||actual[0]?.stringValue!==users[0]||actual[1]?.stringValue!==users[1]||f.body.fields?.status?.stringValue!=='accepted')throw deny();
  return Object.freeze({accepted:true,gateOpen:true}); // both exact rules granted these GETs; no generation/pin claim
 }
 return Object.freeze({readSelfMarkers,readSelfFriendship});
}
function createProductionSelfRuleReads(){if(!SELF_RULE_PORTS_READY)throw deny();throw deny();}
module.exports={SELF_RULE_PORTS_READY,createDemoSelfRuleReads,createProductionSelfRuleReads};
