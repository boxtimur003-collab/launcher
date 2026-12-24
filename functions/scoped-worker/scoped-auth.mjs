import firebase from 'firebase/compat/app';
import 'firebase/compat/auth';
import 'firebase/compat/database';
import 'firebase/compat/firestore';
import policy from '../account-policy.cjs';
const {OWNER,WORKER_UID,isOwner,validUid}=policy;
export const DEMO_PROJECT='demo-timor-worker-scope';
export const DEMO_HOSTS=Object.freeze({auth:'127.0.0.1:9099',database:'127.0.0.1:9009',firestore:'127.0.0.1:8089'});
export const validOwnerUid=uid=>typeof uid==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(uid)&&uid!==WORKER_UID;
const passwordProvider=u=>u?.providerData?.some(p=>p.providerId==='password');
const workerRecord=(u,pinnedOwner)=>u?.uid===WORKER_UID&&!u.disabled&&passwordProvider(u)&&
  typeof u.email==='string'&&u.email.toLowerCase()!==OWNER&&u.customClaims?.timorWorker===true&&u.customClaims?.workerOwnerUid===pinnedOwner;
export function checkDemoEnvironment(){
  if(process.env.FIREBASE_AUTH_EMULATOR_HOST!==DEMO_HOSTS.auth||process.env.FIREBASE_DATABASE_EMULATOR_HOST!==DEMO_HOSTS.database
    ||process.env.FIRESTORE_EMULATOR_HOST!==DEMO_HOSTS.firestore)throw Error('Exact localhost demo emulators required');
}
function requireProductionEnvironment(){
  if(process.env.FIREBASE_AUTH_EMULATOR_HOST||process.env.FIREBASE_DATABASE_EMULATOR_HOST||process.env.FIRESTORE_EMULATOR_HOST)
    throw Error('Unexpected emulator configuration');
}
/** Only the supplied Admin Authentication API is privileged. RTDB/Firestore use ordinary Firebase Auth client. */
export async function connectScopedClient({adminAuth,pinnedOwner,credentials,demo=false,config}){
  if(!validOwnerUid(pinnedOwner)||typeof credentials?.email!=='string'||credentials.email.toLowerCase()===OWNER
    ||typeof credentials.password!=='string'||!credentials.password||credentials.password.length>1024)throw Error('Invalid scoped worker configuration');
  if(demo){checkDemoEnvironment();if(config.projectId!==DEMO_PROJECT||pinnedOwner!=='synthetic-owner')throw Error('Demo config mismatch');}
  else {requireProductionEnvironment();if(config.projectId!=='launcher-timor'||config.databaseURL!=='https://launcher-timor-default-rtdb.asia-southeast1.firebasedatabase.app')throw Error('Unexpected project');}
  const app=firebase.initializeApp(config,'timor-scoped-worker-'+Math.random().toString(36).slice(2));
  const clientAuth=app.auth(),db=app.database(),fs=app.firestore();
  try{
    if(demo){clientAuth.useEmulator('http://'+DEMO_HOSTS.auth,{disableWarnings:true});db.useEmulator('127.0.0.1',9009);fs.useEmulator('127.0.0.1',8089);}
    await clientAuth.setPersistence(firebase.auth.Auth.Persistence.NONE);
    await clientAuth.signInWithEmailAndPassword(credentials.email,credentials.password);
    let loginAuthTime=null;
    const verify=async()=>{
      const user=clientAuth.currentUser;
      if(user?.uid!==WORKER_UID)throw Error('Scoped worker authorization rejected');
      // Forced fresh client token and Auth revocation/disabled checks. Never log the token.
      const idToken=await user.getIdToken(true);
      const decoded=await adminAuth.verifyIdToken(idToken,true);
      if(decoded.uid!==WORKER_UID||decoded.timorWorker!==true||decoded.workerOwnerUid!==pinnedOwner||decoded.firebase?.sign_in_provider!=='password')throw Error('Scoped worker claims rejected');
      const [actor,worker]=await Promise.all([adminAuth.getUser(pinnedOwner),adminAuth.getUser(WORKER_UID)]);
      if(actor.uid!==pinnedOwner||!isOwner(actor)||!workerRecord(worker,pinnedOwner)||!Number.isFinite(decoded.auth_time))throw Error('Scoped worker authorization rejected');
      if(loginAuthTime===null)loginAuthTime=decoded.auth_time;
      const validAfter=Date.parse(worker.tokensValidAfterTime??'');
      if(decoded.auth_time!==loginAuthTime||(Number.isFinite(validAfter)&&validAfter>loginAuthTime*1000))throw Error('Scoped worker session revoked');
      return actor;
    };
    await verify();
    // A destructive cleanup must not use RTDB get() cache fallback. The official
    // shallow REST read obtains ONLY keys from the exact authorized invitation
    // index, using the same ordinary Firebase Auth ID token and no redirects.
    // The URL (including short-lived ID token) is never logged or exported.
    const readRoomKeys=async(uid)=>{
      if(!validUid(uid))throw Error('Invalid invitation index');
      await verify();
      const url=new URL('/watchInvites/'+encodeURIComponent(uid)+'.json',demo?'http://'+DEMO_HOSTS.database:config.databaseURL);
      if(demo)url.searchParams.set('ns',DEMO_PROJECT+'-default-rtdb');
      url.searchParams.set('shallow','true');
      url.searchParams.set('auth',await clientAuth.currentUser.getIdToken());
      try{
        const res=await fetch(url,{redirect:'error',cache:'no-store',signal:AbortSignal.timeout(6000)});
        if(!res.ok)throw Error();
        const value=await res.json();
        if(value===null)return [];
        if(typeof value!=='object'||Array.isArray(value)||Object.keys(value).length>10000||Object.values(value).some(v=>v!==true))throw Error();
        return Object.keys(value).filter(validUid);
      }catch{throw Error('Invitation index unavailable');}
    };
    return {db,fs,verify,readRoomKeys,serverTimestamp:()=>firebase.firestore.FieldValue.serverTimestamp(),
      close:async()=>{try{await clientAuth.signOut();}finally{await app.delete();}}};
  }catch{await app.delete().catch(()=>{});throw Error('Scoped worker sign-in/verification failed');}
}
