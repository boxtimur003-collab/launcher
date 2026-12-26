import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {TUN_TRANSACTION_ENABLED,tunPlanDigest,tunJournalDigest,prepareTunJournal,proposeTunIntent,durableTunIntentReady,proposeTunApplied,beginTunRecovery,inspectTunRollback,compareTunRollback,proposeTunClean,tunRecoveryJournalSettled,type TunPlan,type TunJournal,type TunProofVerifier,type RouteRow,type RouteObservation} from '../src/main/vpn/tunTransaction';
const adapter={guid:'11111111-2222-4333-8444-555555555555',luid:'123456789',index:9,compartment:1};
const row:RouteRow={key:{adapter,store:'ActiveStore',destination:'8.8.8.8/32',nextHop:'0.0.0.0'},metric:17,nativeFingerprint:'f'.repeat(64)};
const plan:TunPlan={transactionId:'a'.repeat(32),adapter,rows:[row]};
const token={consentId:'b'.repeat(32),transactionId:plan.transactionId,planDigest:tunPlanDigest(plan),issuedAt:1000,expiresAt:2000,opaqueProof:'d'.repeat(64)};
// Pure fixture only: never usable as actual native/consent/durability verification.
const proof:TunProofVerifier={verifyConsent:()=>true,verifyJournal:()=>true,verifyObservation:()=>true,verifyInstalled:()=>true,verifyStillOwned:()=>true,verifyRemoval:()=>true};
const receipt=(j:TunJournal)=>({transactionId:j.transactionId,revision:j.revision,journalDigest:tunJournalDigest(j),receiptId:'c'.repeat(32)});
const observed=(matches:RouteRow[]=[]):RouteObservation=>({adapter,key:row.key,matches,observationId:'e'.repeat(32)});
const installedDigest=createHash('sha256').update(JSON.stringify({key:{adapter,store:'ActiveStore',destination:'8.8.8.8/32',nextHop:'0.0.0.0'},metric:17,nativeFingerprint:'f'.repeat(64)})).digest('hex');
function prepare(){return prepareTunJournal(plan,token,1500,proof);}
function intent(){const j=prepare();return proposeTunIntent(j,receipt(j),j.entries[0].entryId,observed(),token,1500,proof);}
function applied(){const j=intent();const e=j.entries[0];return proposeTunApplied(j,receipt(j),e.entryId,observed([row]),{transactionId:j.transactionId,entryId:e.entryId,intentRevision:e.intentRevision,installedDigest,observationId:observed().observationId,receiptId:'9'.repeat(32)},proof);}
test('hard disabled and only canonical unique selective IPv4 host rows accepted',()=>{
 assert.equal(TUN_TRANSACTION_ENABLED,false);
 for(const destination of ['0.0.0.0/0','8.8.8.8/24','127.0.0.1/32','10.0.0.1/32','198.18.0.1/32','008.8.8.8/32','::/0','224.1.1.1/32'])assert.throws(()=>tunPlanDigest({...plan,rows:[{...row,key:{...row.key,destination}}]}));
 assert.throws(()=>tunPlanDigest({...plan,rows:[row,row]}));assert.throws(()=>tunPlanDigest({...plan,rows:[{...row,key:{...row.key,store:'PersistentStore'}}]}));assert.throws(()=>tunPlanDigest({...plan,rows:[{...row,key:{...row.key,nextHop:'1.2.3.4'}}]}));
 assert.throws(()=>prepareTunJournal(plan,token,2000,proof));assert.throws(()=>prepareTunJournal(plan,token,1500,{...proof,verifyConsent:()=>false}));
});
test('intent requires exact durable journal, consent and absence; recovery locks new work',()=>{
 const j=prepare(),e=j.entries[0];
 assert.throws(()=>proposeTunIntent(j,{...receipt(j),revision:1},e.entryId,observed(),token,1500,proof));
 assert.throws(()=>proposeTunIntent(j,receipt(j),e.entryId,observed([row]),token,1500,proof));
 const pending=intent();assert.equal(durableTunIntentReady(pending,receipt(pending),e.entryId,observed(),token,1500,proof),true);
 assert.equal(durableTunIntentReady(pending,receipt(pending),e.entryId,observed(),token,2000,proof),false);
 assert.equal(durableTunIntentReady(pending,receipt(pending),e.entryId,observed([row]),token,1500,proof),false);
 const recovery=beginTunRecovery(pending,receipt(pending),proof);assert.equal(durableTunIntentReady(recovery,receipt(recovery),e.entryId,observed(),token,1500,proof),false);
 assert.equal(tunRecoveryJournalSettled(recovery,receipt(recovery),proof),false);
 assert.deepEqual(inspectTunRollback(recovery,receipt(recovery),e.entryId,observed([row]),proof),{entryId:e.entryId,kind:'blocked',reason:'unproved-intent'});
 const done=proposeTunClean(recovery,receipt(recovery),e.entryId,observed(),null,proof);assert.equal(tunRecoveryJournalSettled(done,receipt(done),proof),true);
});
test('applied exact ownership required; fresh comparison refuses changed or foreign rows',()=>{
 const j=applied(),recovery=beginTunRecovery(j,receipt(j),proof),e=j.entries[0];
 assert.equal(compareTunRollback(recovery,receipt(recovery),e.entryId,observed([row]),proof),true);
 for(const altered of [{...row,metric:18},{...row,nativeFingerprint:'a'.repeat(64)},{...row,key:{...row.key,adapter:{...adapter,index:10}}}])assert.equal(compareTunRollback(recovery,receipt(recovery),e.entryId,observed([altered]),proof),false);
 assert.equal(compareTunRollback(recovery,receipt(recovery),e.entryId,observed([row]),{...proof,verifyStillOwned:()=>false}),false);
 assert.equal(compareTunRollback(recovery,receipt(recovery),e.entryId,observed([row]),{...proof,verifyJournal:()=>false}),false);
 assert.equal(compareTunRollback(recovery,receipt(recovery),e.entryId,observed([row,row]),proof),false);
 assert.throws(()=>proposeTunClean(recovery,receipt(recovery),e.entryId,observed([row]),null,proof));
 const done=proposeTunClean(recovery,receipt(recovery),e.entryId,observed(),null,proof);assert.equal(tunRecoveryJournalSettled(done,receipt(done),proof),true);
 assert(!JSON.stringify(done).includes(token.opaqueProof));
});
