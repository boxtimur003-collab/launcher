import {generateKeyPairSync} from 'node:crypto';
import {writeFileSync} from 'node:fs';
import {createAccountCapabilityFixture} from '../functions/account-capability-lease-draft.cjs';
import {makeOwnerEnrollmentFixture} from '../functions/owner-enrollment-draft.cjs';
import {createPionCapabilitySnapshotFixture} from './pion-capability-snapshot-draft.mjs';
const OWNER='owner-fixture@example.invalid',UID='fixture-owner',SUBJECT='fixture-subject',OTHER='fixture-other',A='Bearer synthetic.owner.token',S='Bearer synthetic.subject.token',T='Bearer synthetic.other.token';
export async function makeFixture(){
 let wall=1800000000000,session='a'.repeat(32),ownerRevoked=false,subjectRevoked=false,eligible=true,pin=null,challenge=null,readHook=null;const authTime=Math.floor(wall/1000)-10,records=new Map();const {privateKey,publicKey}=generateKeyPairSync('ed25519');
 const enrolled=makeOwnerEnrollmentFixture({ownerEmail:OWNER,clock:()=>wall,ports:{async verifyIdToken(token,revoked){if(token!==A.slice(7)||!revoked||ownerRevoked)throw Error('deny');return {uid:UID,sub:UID,email:OWNER,email_verified:true,auth_time:authTime,iat:authTime+1,exp:authTime+1800,firebase:{sign_in_provider:'google.com',identities:{'google.com':['synthetic-google-subject']}}};},async getAuthUser(who){if(who!==UID)throw Error('deny');return {uid:UID,email:OWNER,emailVerified:true,disabled:false,providerData:[{providerId:'google.com',uid:'synthetic-google-subject'}],tokensValidAfterTime:new Date((authTime-1)*1000).toISOString()};},async deletedStatus(who){if(who!==UID)throw Error('deny');return {firestore:false,rtdb:false};},async readPin(){return pin&&structuredClone(pin);},async issueChallenge(c){challenge=structuredClone(c);return {issued:true,challenge:structuredClone(c)};},async consumeAndCreatePin(x){if(pin||x.nonceHash!==challenge.nonceHash)throw Error('deny');pin=structuredClone(x.pin);return {created:true,pin:structuredClone(pin)};}}});
 const c=await enrolled.call(A,{action:'begin'});await enrolled.call(A,{action:'confirm-owner-enrollment',challenge:c.challenge});
 const self=async token=>{const who=token===S?SUBJECT:token===T?OTHER:null;if(!who||subjectRevoked)throw Error('deny');return {uid:who,authTime,sessionGeneration:who===SUBJECT?session:'b'.repeat(32),expiresAt:(authTime+1800)*1000};};
 // In-memory trusted fence/transaction, no live database/credentials.
 const fence=who=>({uid:who,authTime,sessionGeneration:who===SUBJECT?session:'b'.repeat(32),enabled:!subjectRevoked,expiresAt:wall+10000});
 const verifyPinnedActor=token=>enrolled.verifyPinnedActor(token);
 const authority=createAccountCapabilityFixture({clock:()=>wall,ports:{verifyPinnedActor,verifySelfActor:self,proveEligibleTarget:async who=>eligible&&(who===SUBJECT||who===OTHER),async transact(who,fn){if(who!==SUBJECT&&who!==OTHER)throw Error('deny');const r=fn({record:records.has(who)?structuredClone(records.get(who)):null,ownerFence:{uid:UID,authTime,enabled:!ownerRevoked,expiresAt:wall+1000},sessionFence:fence(who)});if(r.next!==null)records.set(who,structuredClone(r.next));return {committed:true,result:structuredClone(r.result)};}}});
 const readPrivateState=async who=>{if(who!==SUBJECT&&who!==OTHER)throw Error('deny');if(readHook){const f=readHook;readHook=null;await f();}return {record:records.has(who)?structuredClone(records.get(who)):null,sessionFence:fence(who)};};
 const options={authority,verifyPinnedActor,verifySelfActor:self,readPrivateState,privateKey,clock:()=>wall};
 const adapter=createPionCapabilitySnapshotFixture(options),foreignRoomAdapter=createPionCapabilitySnapshotFixture({...options,roomId:'fixture-other-room'});
 return {adapter,foreignRoomAdapter,authority,publicKey,records,now:()=>wall,subjectUid:SUBJECT,session:()=>session,set:(action,allowed,expectedRevision,token=A)=>adapter.policy(token,{subjectUid:SUBJECT,action,allowed,expectedRevision}),issue:async(action,token=S)=>(await authority.call(token,{operation:'issue',data:{action}})).lease,allow:(action,lease,token=S)=>adapter.allow(token,{action,lease}),advance:n=>{wall+=n;},alter(x){if('session'in x)session=x.session;if('ownerRevoked'in x)ownerRevoked=x.ownerRevoked;if('subjectRevoked'in x)subjectRevoked=x.subjectRevoked;if('eligible'in x)eligible=x.eligible;if('readHook'in x)readHook=x.readHook;}};
}
export async function generateFixture(){
 const f=await makeFixture(),receipts={};
 receipts.voiceFence=await f.set('voice',true,0);f.advance(1);const voice=await f.issue('voice');receipts.voiceAllow=await f.allow('voice',voice);f.advance(1);receipts.foreignRoomAllow=await f.foreignRoomAdapter.allow(S,{action:'voice',lease:voice});f.advance(1);receipts.foreignSubjectFence=await f.adapter.policy(A,{subjectUid:OTHER,action:'voice',allowed:true,expectedRevision:0});f.advance(1);const otherLease=await f.issue('voice',T);receipts.foreignSubjectAllow=await f.adapter.allow(T,{action:'voice',lease:otherLease});f.advance(1);
 receipts.cameraFence=await f.set('camera',true,1);f.advance(1);const camera=await f.issue('camera');receipts.cameraAllow=await f.allow('camera',camera);f.advance(1);
 receipts.screenFence=await f.set('screen',true,2);f.advance(1);const screen=await f.issue('screen');receipts.screenAllow=await f.allow('screen',screen);f.advance(1);
 receipts.cameraRevoke=await f.set('camera',false,3);f.advance(1);
 // Unrelated voice renewal has newer global policy revision but same voice epoch.
 const voiceRenew=await f.issue('voice');receipts.voiceRenew=await f.allow('voice',voiceRenew);f.advance(1);
 receipts.cameraRegrant=await f.set('camera',true,4);f.advance(1);const newCamera=await f.issue('camera');receipts.cameraFresh=await f.allow('camera',newCamera);f.advance(1);
 const oldSession=f.session();f.alter({session:'c'.repeat(32)});const newVoice=await f.issue('voice');receipts.voiceNewSession=await f.allow('voice',newVoice);f.advance(1);
 return {publicKeyDer:f.publicKey.export({type:'spki',format:'der'}).toString('base64'),subjectUid:f.subjectUid,roomId:'fixture-relay-room',oldSession,newSession:f.session(),now:f.now(),receipts};
}
if(process.argv[2]==='--write-fixture'&&process.argv[3]&&process.argv.length===4){const result=await generateFixture();writeFileSync(process.argv[3],JSON.stringify(result,null,2)+'\n',{mode:0o600});console.log('PION_SIGNED_SYNTHETIC_RECEIPTS_READY');}
