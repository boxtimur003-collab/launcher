'use strict';
/** Dormant trusted-server composition only. No route, Firebase SDK, key file,
 * real actor or production factory. Reads private signed-receipt source only
 * through the actual account capability authority's same-store transaction. */
const {sign}=require('node:crypto');
const {createAccountCapabilityFixture}=require('./account-capability-lease-draft.cjs');
const PION_CAPABILITY_SERVICE_READY=false;
const AUD='timor-pion-owned-relay-fixture',MAX=10000,MAX_RECEIPT_AGE=1000,PROVENANCE='server-owned-fixture';
const ACTIONS=Object.freeze(['voice','camera','screen']);
const deny=()=>Error('pion-capability-service-unavailable');const ok=x=>{if(!x)throw deny();};
const exact=(x,keys)=>!!x&&typeof x==='object'&&!Array.isArray(x)&&[Object.prototype,null].includes(Object.getPrototypeOf(x))&&Reflect.ownKeys(x).length===keys.length&&keys.every(k=>{const d=Object.getOwnPropertyDescriptor(x,k);return !!d&&d.enumerable&&Object.hasOwn(d,'value');});
const uid=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(x)&&x!=='timor-worker-v1'&&!/^__.*__$/.test(x);
const epoch=x=>typeof x==='string'&&/^[a-f0-9]{32}$/.test(x);const lease=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);const int=x=>Number.isSafeInteger(x)&&x>0&&x<Number.MAX_SAFE_INTEGER;
const kind=a=>a==='voice'?'audio':'video';
function signingBytes(s){return Buffer.from([String(s.v),s.audience,s.roomId,s.subjectUid,s.sessionGeneration,s.action,s.kind,s.trackId,String(s.policyRevision),s.actionGeneration,s.mode,s.policyAllowed?'1':'0',String(s.issuedAt),String(s.expiresAt)].join('\n'),'ascii');}
function createProductionPionCapabilityService(){throw deny();}
/** Fixture factory only: actual authority verifies immutable owner/current
 * subject and uses the exact private store transaction. `authorityPorts`
 * must be trusted fixture ports, never supplied by a renderer or client.
 * Media binding provenance is same-store server-owned fixture identity,
 * not a trust claim about physical camera vs display. */
function createPionCapabilityServiceFixture({authorityPorts,privateKey,roomId='fixture-relay-room',clock=()=>Date.now()}){
 ok(privateKey?.type==='private'&&privateKey.asymmetricKeyType==='ed25519'&&/^fixture-[A-Za-z0-9_-]{1,64}$/.test(roomId)&&typeof clock==='function');
 const authority=createAccountCapabilityFixture({ports:authorityPorts,clock});
 const now=()=>{const t=clock();ok(int(t));return t;};
 function seal(r,mode,sessionGeneration){
  const at=now();ok(uid(r.subjectUid)&&ACTIONS.includes(r.action)&&int(r.policyRevision)&&epoch(r.actionGeneration)&&typeof r.policyAllowed==='boolean'&&int(r.authorizedAt)&&r.authorizedAt<=at&&at-r.authorizedAt<=MAX_RECEIPT_AGE&&int(r.expiresAt)&&r.expiresAt>at);const expiresAt=Math.min(r.expiresAt,at+MAX);
  const snapshot=Object.freeze({v:1,audience:AUD,roomId,subjectUid:r.subjectUid,sessionGeneration,action:r.action,kind:kind(r.action),trackId:r.action,policyRevision:r.policyRevision,actionGeneration:r.actionGeneration,mode,policyAllowed:r.policyAllowed,issuedAt:at,expiresAt});
  return Object.freeze({...snapshot,signature:sign(null,signingBytes(snapshot),privateKey).toString('base64url')});
 }
 async function policy(token,raw){ok(exact(raw,['subjectUid','action','allowed','expectedRevision'])&&uid(raw.subjectUid)&&ACTIONS.includes(raw.action)&&typeof raw.allowed==='boolean'&&Number.isSafeInteger(raw.expectedRevision)&&raw.expectedRevision>=0);const request=Object.freeze({...raw});
  const r=await authority.serverReceipts.setMediaPolicy(token,request);ok(exact(r,['subjectUid','action','policyRevision','actionGeneration','policyAllowed','authorizedAt','expiresAt'])&&r.subjectUid===request.subjectUid&&r.action===request.action&&r.policyAllowed===request.allowed);return seal(r,'fence','-');}
 async function issue(token,raw){ok(exact(raw,['action'])&&ACTIONS.includes(raw.action));return authority.call(token,{operation:'issue',data:{action:raw.action}});}
 async function allow(token,raw){ok(exact(raw,['action','lease'])&&ACTIONS.includes(raw.action)&&lease(raw.lease));const request=Object.freeze({...raw}),scope=Object.freeze({roomId,trackId:request.action,kind:kind(request.action)});
  // Single final same-store admission receipt carries exact actor/session,
  // policy and media-binding provenance. No separate raw state read port.
  const r=await authority.serverReceipts.admitMediaLease(token,request,scope);ok(exact(r,['subjectUid','sessionGeneration','authTime','roomId','trackId','action','kind','policyRevision','actionGeneration','policyAllowed','provenance','authorizedAt','expiresAt'])&&epoch(r.sessionGeneration)&&int(r.authTime)&&r.roomId===roomId&&r.trackId===request.action&&r.action===request.action&&r.kind===scope.kind&&r.provenance===PROVENANCE&&r.policyAllowed===true);return seal(r,'allow',r.sessionGeneration);}
 return Object.freeze({async policy(token,raw){try{return await policy(token,raw);}catch{throw deny();}},async issue(token,raw){try{return await issue(token,raw);}catch{throw deny();}},async allow(token,raw){try{return await allow(token,raw);}catch{throw deny();}}});
}
module.exports={PION_CAPABILITY_SERVICE_READY,createProductionPionCapabilityService,createPionCapabilityServiceFixture,signingBytes};
