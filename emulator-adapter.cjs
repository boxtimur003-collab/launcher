'use strict';
/** Exact demo-only Admin adapters, no live database/credentials. All writes are
 * server transactions on two fixed private Firestore docs. No user listing,
 * no production route, no other user's Auth record. */
const assert=require('node:assert/strict');
const {makeOwnerEnrollmentFixture}=require('./owner-enrollment-draft.cjs');
const PROJECT='demo-timor-owner-enroll',AUTH='127.0.0.1:9193',FS='127.0.0.1:8097',DB='127.0.0.1:9037';
function makeDemoEnrollment({app,auth,firestore,db,clock=()=>Date.now()}){
 assert.equal(app.options.projectId,PROJECT);
 assert.equal(process.env.FIREBASE_AUTH_EMULATOR_HOST,AUTH);assert.equal(process.env.FIRESTORE_EMULATOR_HOST,FS);assert.equal(process.env.FIREBASE_DATABASE_EMULATOR_HOST,DB);
 assert.equal(app.options.databaseURL,'https://'+PROJECT+'-default-rtdb.firebaseio.com');
 const pinRef=firestore.doc('ownerEnrollment/current'),challengeRef=firestore.doc('ownerEnrollmentChallenges/current');
 const delRef=who=>firestore.doc('deletedAccounts/'+who);
 const snap=s=>s.exists?s.data():null;
 const deny=()=>Error('fixture-store-denied');
 const ports={
   verifyIdToken:(token,check)=>{assert.equal(check,true);return auth.verifyIdToken(token,true);},
   getAuthUser:who=>auth.getUser(who),
   async deletedStatus(who){const [f,r]=await Promise.all([delRef(who).get(),db.ref('deletedAccounts/'+who).get()]);return {firestore:f.exists,rtdb:r.exists()};},
   async readPin(){return snap(await pinRef.get());},
   issueChallenge(c){return firestore.runTransaction(async tx=>{
     const [pin,old,deleted]=await Promise.all([tx.get(pinRef),tx.get(challengeRef),tx.get(delRef(c.ownerUid))]);
     const prior=snap(old),now=clock();
     if(pin.exists||deleted.exists||now<c.issuedAt||now>=c.expiresAt||prior&&(!Number.isSafeInteger(prior.expiresAt)||prior.expiresAt>now))throw deny();
     if(old.exists)tx.set(challengeRef,c);else tx.create(challengeRef,c);
     return {issued:true,challenge:c};
   });},
   consumeAndCreatePin(x){return firestore.runTransaction(async tx=>{
     const [pin,challenge,deleted]=await Promise.all([tx.get(pinRef),tx.get(challengeRef),tx.get(delRef(x.pin.ownerUid))]);
     const c=snap(challenge),now=clock();
     if(pin.exists||deleted.exists||!c||c.v!==1||c.ownerUid!==x.pin.ownerUid||c.googleSubjectSha256!==x.pin.googleSubjectSha256||c.authTime!==x.authTime||c.nonceHash!==x.nonceHash||
        !Number.isSafeInteger(c.issuedAt)||!Number.isSafeInteger(c.expiresAt)||c.expiresAt-c.issuedAt>60000||now<c.issuedAt||x.now<c.issuedAt||x.now>now||now>=c.expiresAt)throw deny();
     tx.create(pinRef,x.pin);tx.delete(challengeRef);
     return {created:true,pin:x.pin};
   });}
 };
 return makeOwnerEnrollmentFixture({ownerEmail:'owner-bootstrap@example.invalid',ports,clock});
}
module.exports={PROJECT,AUTH,FS,DB,makeDemoEnrollment};
