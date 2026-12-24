import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {initializeApp,applicationDefault} from 'firebase-admin/app';
import {getAuth} from 'firebase-admin/auth';
import {connectScopedClient,validOwnerUid} from './scoped-auth.mjs';
import {scopedAccountActions} from './actions.mjs';
import {scopedSearch} from './search.mjs';
import {startScopedQueue} from './queue.mjs';
// Separate, explicit candidate entrypoint. No import of legacy index.cjs or Admin database/Firestore.
if(process.env.TIMOR_SCOPED_WORKER!=='enabled'||!validOwnerUid(process.env.TIMOR_SCOPED_OWNER_UID)
  ||!process.env.CREDENTIALS_DIRECTORY||process.env.GOOGLE_APPLICATION_CREDENTIALS!==join(process.env.CREDENTIALS_DIRECTORY||'','auth-sa.json')||process.env.FIREBASE_AUTH_EMULATOR_HOST||process.env.FIREBASE_DATABASE_EMULATOR_HOST||process.env.FIRESTORE_EMULATOR_HOST){
  console.error('Scoped worker is disabled or not configured.');process.exitCode=1;
}else{
  const pinnedOwner=process.env.TIMOR_SCOPED_OWNER_UID,report=msg=>console.warn(msg);
  // Public Firebase config only. App password and dedicated Auth SA credential remain in systemd credentials.
  const config={projectId:'launcher-timor',authDomain:'launcher-timor.firebaseapp.com',databaseURL:'https://launcher-timor-default-rtdb.asia-southeast1.firebasedatabase.app',apiKey:'AIzaSyBrTeyaF7ldjd5h4Nq8DMGpJyL4YRd5ytw',appId:'1:660323428101:web:abca786794bf8dfb68f96c'};
  let client;
  try{
    const credentials=JSON.parse(await readFile(join(process.env.CREDENTIALS_DIRECTORY,'worker-app.json'),'utf8'));
    const authApp=initializeApp({projectId:config.projectId,credential:applicationDefault()},'timor-scoped-auth-only');
    const adminAuth=getAuth(authApp);
    client=await connectScopedClient({adminAuth,pinnedOwner,credentials,config});
    const actions=scopedAccountActions({...client,adminAuth,pinnedOwner,roomIndexVerified:process.env.TIMOR_SCOPED_ROOM_INDEX_VERIFIED==='yes'});
    const queue=startScopedQueue({...client,pinnedOwner,accounts:actions,search:scopedSearch(client.verify),accountsEnabled:process.env.CINEMA_ACCOUNTS==='enabled',
      diagnosticsEnabled:process.env.CINEMA_DIAGNOSTICS==='enabled',report,onFatal:()=>{void client.close().catch(()=>{});process.exitCode=1;}});
    const stop=async()=>{await queue.stop();await client.close().catch(()=>{});};
    process.once('SIGTERM',()=>void stop());process.once('SIGINT',()=>void stop());
    console.log('Scoped worker started.');
  }catch{await client?.close().catch(()=>{});console.error('Scoped worker startup failed.');process.exitCode=1;}
}
