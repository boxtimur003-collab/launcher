import policy from '../account-policy.cjs';
const {OWNER,WORKER_UID,isWorker,isOwner,validUid,validateDelete}=policy;
const fail=code=>Object.assign(Error('Scoped account request rejected'),{code});
const accountUid=validUid;
const basicProfile=(u,profile,actor)=>({uid:u.uid,email:u.email||'',name:profile?.get('name')||u.displayName||'',
  verified:u.emailVerified,disabled:u.disabled,registered:u.metadata.creationTime||'',lastSignIn:u.metadata.lastSignInTime||'',
  protected:u.uid===actor.uid||u.email?.toLowerCase()===OWNER,provider:u.providerData.map(p=>p.providerId).join(', ')||'anonymous'});
export function scopedAccountActions({db,fs,adminAuth,verify,readRoomKeys,serverTimestamp,pinnedOwner,roomIndexVerified=false}){
  async function actor(){const u=await verify();if(!isOwner(u)||u.uid!==pinnedOwner)throw fail('permission-denied');return u;}
  async function list(pageToken){
    const owner=await actor();
    if(pageToken!==undefined&&pageToken!==null&&(typeof pageToken!=='string'||pageToken.length>4096))throw fail('invalid-argument');
    const page=await adminAuth.listUsers(100,pageToken||undefined);
    const users=page.users.filter(u=>!isWorker(u)&&accountUid(u.uid)),accounts=[];
    // Bounded individual reads only; no collection list or Admin Firestore getAll.
    for(let i=0;i<users.length;i+=10){
      const batch=users.slice(i,i+10),profiles=await Promise.all(batch.map(u=>fs.doc('users/'+u.uid).get({source:'server'})));
      accounts.push(...batch.map((u,j)=>basicProfile(u,profiles[j],owner)));
    }
    await actor();return {accounts,nextPageToken:page.pageToken||null};
  }
  async function remove(data){
    const owner=await actor(),uid=data?.uid;
    if(!accountUid(uid)||data.confirmUid!==uid)throw fail('invalid-argument');
    if(uid===WORKER_UID||uid===pinnedOwner)throw fail('failed-precondition');
    if(!roomIndexVerified)throw fail('failed-precondition'); // operator must verify/repair legacy indexes first
    const target=await adminAuth.getUser(uid).catch(e=>{if(e.code==='auth/user-not-found')throw fail('not-found');throw e;});
    const invalid=validateDelete(owner,target,data.confirmUid);if(invalid)throw fail(invalid);
    await actor();
    // Tombstones before deleting profile, diagnostics, media access or Auth.
    await Promise.all([
      fs.doc('deletedAccounts/'+uid).set({at:serverTimestamp(),by:owner.uid}),
      db.ref('deletedAccounts/'+uid).set(true),
    ]);
    await actor();
    await fs.runTransaction(async tx=>{
      const userRef=fs.doc('users/'+uid),profile=await tx.get(userRef),lower=profile.get('lower');
      let nickRef,nick;
      if(typeof lower==='string'&&/^[a-z0-9_]{3,16}$/.test(lower)){nickRef=fs.doc('usernames/'+lower);nick=await tx.get(nickRef);}
      if(nickRef&&nick?.get('uid')===uid)tx.delete(nickRef);
      tx.delete(userRef);tx.delete(fs.doc('gateOk/'+uid));
    });
    const roomKeys=new Set();
    for(const id of [uid,pinnedOwner]){
      for(const room of await readRoomKeys(id))if(accountUid(room))roomKeys.add(room);
    }
    // Never read watchTickets or room contents. Tombstoned target's exact leaves only.
    const cleanup={[`watchInvites/${uid}`]:null,[`gate/ok/${uid}`]:null,[`status/${uid}`]:null,[`lastActive/${uid}`]:null,[`diag/${uid}`]:null,
      [`diagAsk/${uid}`]:null,[`diagSessions/${uid}`]:null,[`diagAskSessions/${uid}`]:null,[`allow/${uid}`]:null,[`owner/titles/${uid}`]:null};
    for(const room of roomKeys){
      cleanup[`watchTickets/${room}/${uid}`]=null;
      for(const field of ['requests','members','voice','sig','castSig'])cleanup[`watch/${room}/${field}/${uid}`]=null;
    }
    await actor();await db.ref().update(cleanup);
    // Revalidate both owner and target, then revoke and delete; partial cleanup leaves tombstone in place.
    const freshOwner=await actor(),freshTarget=await adminAuth.getUser(uid);
    const lastInvalid=validateDelete(freshOwner,freshTarget,uid);if(lastInvalid)throw fail(lastInvalid);
    await adminAuth.revokeRefreshTokens(uid);
    await actor();await adminAuth.deleteUser(uid);
    return {deleted:true,uid};
  }
  return async data=>{if(data?.action==='list')return list(data.pageToken);if(data?.action==='delete')return remove(data);throw fail('invalid-argument');};
}
