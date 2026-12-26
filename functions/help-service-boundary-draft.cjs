'use strict';
/** Source-only server trust boundary for semantic assistance. No endpoint is
 * exported from the existing Firebase index/worker; no native OS control.
 * Separate service identity, explicit immutable owner pin, current Auth +
 * deletion metadata and bounded peer sessions must be reviewed before launch. */
const {createHelpBroker}=require('./help-broker.cjs');
const {FieldValue}=require('firebase-admin/firestore');
const HELP_SERVICE_READY=false;
const PROJECT='demo-timor-help-trusted',AUTH_HOST='127.0.0.1:9100',FIRESTORE_HOST='127.0.0.1:8086',DB_HOST='127.0.0.1:9020';
const uidOk=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(v)&&v!=='timor-worker-v1';
const emailOk=v=>typeof v==='string'&&v.length>2&&v.length<=254&&v===v.toLowerCase()&&/^[^\s@]+@[^\s@]+$/.test(v);
const fail=()=>Error('Help authority unavailable');
const authTimeValid=(authTime,now)=>Number.isSafeInteger(authTime)&&authTime>0&&authTime*1000<=now&&now-authTime*1000<=15*60*1000;
const providerIds=user=>Array.isArray(user?.providerData)?user.providerData.map(x=>x?.providerId):[];
const exact=(v,keys)=>!!v&&typeof v==='object'&&Object.getPrototypeOf(v)===Object.prototype&&Reflect.ownKeys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k)&&Object.getOwnPropertyDescriptor(v,k)?.get===undefined&&Object.getOwnPropertyDescriptor(v,k)?.set===undefined);
/** Only this local demo constructor is usable. Production must separately
 * supply trusted pinned configuration and least-privilege services; existing
 * cinema worker's reconstructed email claims are not a valid token. */
function makeDemoHelpService({app,auth,firestore,db,pinnedOwnerUid,pinnedOwnerEmail}){
 if(app?.options?.projectId!==PROJECT||auth?.app!==app||firestore?.projectId!==PROJECT||db?.app!==app||process.env.FIREBASE_AUTH_EMULATOR_HOST!==AUTH_HOST||process.env.FIRESTORE_EMULATOR_HOST!==FIRESTORE_HOST||process.env.FIREBASE_DATABASE_EMULATOR_HOST!==DB_HOST||!uidOk(pinnedOwnerUid)||!emailOk(pinnedOwnerEmail))throw fail();
 const currentAccount=async(uid,authTime,claimedEmail=null)=>{
  if(!uidOk(uid)||!authTimeValid(authTime,Date.now()))return false;
  try{
   const u=await auth.getUser(uid),validAfter=Date.parse(u.tokensValidAfterTime??''),providers=providerIds(u);
   if(u.uid!==uid||u.disabled!==false||u.emailVerified!==true||!emailOk(u.email)||claimedEmail!==null&&u.email!==claimedEmail||u.customClaims?.timorWorker===true||!Number.isFinite(validAfter)||authTime*1000<validAfter||!providers.length)return false;
   if(uid===pinnedOwnerUid){if(u.email!==pinnedOwnerEmail||!providers.includes('google.com'))return false;}
   else if(u.email===pinnedOwnerEmail||!providers.some(p=>p==='google.com'||p==='password'))return false;
   // Exact marker in both stores, including after the broker transaction.
   // Firestore PIN/friendship/deletion are ALSO checked transactionally by
   // the broker; the two stores and Auth cannot be made atomically current.
   const rtdbDeleted=(await db.ref('deletedAccounts/'+uid).get()).exists();
   const firestoreDeleted=(await firestore.doc('deletedAccounts/'+uid).get()).exists;
   return !rtdbDeleted&&!firestoreDeleted;
  }catch{return false;}
 };
 const proveToken=async token=>{
  if(typeof token!=='string'||token.length<10||token.length>8192||!/^[A-Za-z0-9._-]+$/.test(token))throw fail();
  const c=await auth.verifyIdToken(token,true),now=Date.now();
  if(!uidOk(c.uid)||c.sub!==c.uid||!emailOk(c.email)||c.email_verified!==true||c.timorWorker===true||!authTimeValid(c.auth_time,now)||!Number.isSafeInteger(c.iat)||c.iat<c.auth_time||c.iat*1000>now||!Number.isSafeInteger(c.exp)||c.exp>Math.floor(Number.MAX_SAFE_INTEGER/1000)||c.exp<=c.iat||c.exp*1000<=now)throw fail();
  if(c.uid===pinnedOwnerUid){if(c.email!==pinnedOwnerEmail||c.firebase?.sign_in_provider!=='google.com')throw fail();}
  else if(c.email===pinnedOwnerEmail||!['google.com','password'].includes(c.firebase?.sign_in_provider))throw fail();
  if(!await currentAccount(c.uid,c.auth_time,c.email))throw fail();
  return c;
 };
 const broker=createHelpBroker({auth,firestore,serverTimestamp:()=>FieldValue.serverTimestamp(),pinnedOwnerUid,enabled:true,requireTrustedPeer:true,peerGuard:({uid,authTime})=>currentAccount(uid,authTime)});
 return Object.freeze({
  /** Narrow one already-authenticated HTTP callable envelope. Actor always
   * derived from an actual verified token, never supplied by a caller or chat. */
  async call(token,input){
   if(!exact(input,['data'])||!input.data||typeof input.data!=='object'||Array.isArray(input.data)||Buffer.byteLength(JSON.stringify(input))>4096)throw fail();
   const p=await proveToken(token);
   const result=await broker({auth:{uid:p.uid},rawRequest:{headers:{authorization:'Bearer '+token}},data:input.data});
   // Do not return an authority-bearing reply after this account's token or
   // Auth record changed while the Firestore transaction was running.
   const after=await proveToken(token);if(after.uid!==p.uid||after.auth_time!==p.auth_time)throw fail();
   return {result};
  }
 });
}
module.exports={HELP_SERVICE_READY,makeDemoHelpService,PROJECT,AUTH_HOST,FIRESTORE_HOST,DB_HOST};
