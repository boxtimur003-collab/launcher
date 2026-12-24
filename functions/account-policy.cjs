'use strict';
const OWNER='boxtimur003@gmail.com';
const WORKER_UID='timor-worker-v1';
const isWorker=u=>!!u&&(u.uid===WORKER_UID||u.customClaims?.timorWorker===true);
const isOwner=u=>!!u&&!isWorker(u)&&typeof u.email==='string'&&u.email.toLowerCase()===OWNER&&u.emailVerified===true&&!u.disabled;
const validUid=uid=>typeof uid==='string'&&uid.length>0&&uid.length<=128&&![...uid].some(c=>'.#$[]/'.includes(c)||c.charCodeAt(0)<32||c.charCodeAt(0)===127);
function validateDelete(actor,target,confirmedUid){
  if(!isOwner(actor))return 'permission-denied';
  if(!target||!validUid(target.uid)||confirmedUid!==target.uid)return 'invalid-argument';
  if(isWorker(target)||target.uid===actor.uid||target.email?.toLowerCase()===OWNER)return 'failed-precondition';
  return null;
}
module.exports={OWNER,WORKER_UID,isWorker,isOwner,validUid,validateDelete};
