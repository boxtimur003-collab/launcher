'use strict';
// Unregistered, no scheduler: a trusted account-scoped maintenance caller only.
const VPN_SYNC_RETENTION_ENABLED=false;
const uid=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(x)&&!/^__.*__$/.test(x);
const id=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
/** Clear expired ephemeral device lease metadata only, never key/profiles/tombstones/sequence.
 * One bounded batch. Exact transaction rechecks; no collectionGroup or unbounded enumeration. */
async function expireVpnDeviceSessionsDraft(firestore,accountUid,clock=()=>Date.now()){
 if(!uid(accountUid))throw Error('VPN retention unavailable');
 const now=clock();if(!Number.isSafeInteger(now)||now<=0)throw Error('VPN retention unavailable');
 const root='vpnSyncAccounts/'+accountUid+'/devices',query=firestore.collection(root).where('expiresAt','>',0).where('expiresAt','<=',now).limit(25);
 return firestore.runTransaction(async tx=>{
  const snapshot=await tx.get(query);if(snapshot.size>25)throw Error('VPN retention unavailable');
  const expired=[];
  for(const s of snapshot.docs){const d=s.data();if(!id(s.id)||s.ref.path!==root+'/'+s.id||!d||d.uid!==accountUid||!Number.isSafeInteger(d.expiresAt)||d.expiresAt<=0||d.expiresAt>now)continue;expired.push(s.ref);}
  for(const ref of expired)tx.update(ref,{session:null,authTime:null,expiresAt:0});
  return {cleared:expired.length};
 });
}
module.exports={VPN_SYNC_RETENTION_ENABLED,expireVpnDeviceSessionsDraft};
