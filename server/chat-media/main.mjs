// Production entry point. Fails closed without explicit credentials and enable flag.
import {applicationDefault,initializeApp} from 'firebase-admin/app';
import {getAuth} from 'firebase-admin/auth';
import {getFirestore} from 'firebase-admin/firestore';
import {getDatabase} from 'firebase-admin/database';
import path from 'node:path';
import {createAccess} from './access.mjs';
import {makeStorage} from './storage.mjs';
import {createChatMediaServer} from './server.mjs';

if(process.env.TIMOR_CHAT_MEDIA_ENABLED!=='1'||!process.env.GOOGLE_APPLICATION_CREDENTIALS||!path.isAbsolute(process.env.GOOGLE_APPLICATION_CREDENTIALS))throw Error('Chat media: explicit enable flag and server-only Firebase credential are required.');
const dir=process.env.CHAT_MEDIA_DIR||'/var/lib/timor-chat-media';
if(!path.isAbsolute(dir)||dir==='/'||dir.startsWith('/var/lib/timor-media'))throw Error('Chat media must have a separate private data directory.');
const app=initializeApp({credential:applicationDefault(),projectId:'launcher-timor',databaseURL:'https://launcher-timor-default-rtdb.asia-southeast1.firebasedatabase.app'});
const auth=getAuth(app),db=getFirestore(app),rtdb=getDatabase(app);
const access=createAccess({
 verifyToken:token=>auth.verifyIdToken(token,true),
 firestoreGet:async p=>{const s=await db.doc(p).get();return s.exists?s.data():null;},
 rtdbGet:async p=>(await rtdb.ref(p).get()).val(),
});
const storage=await makeStorage(dir);
const server=createChatMediaServer({access,storage});
server.listen(8788,'127.0.0.1',()=>console.info('Private chat media service started on localhost:8788'));
