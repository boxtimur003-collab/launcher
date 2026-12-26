/** Synthetic default Firebase Auth app, same exact persistence choices as the
 * source-only first-party route. No actual Google popup or live project. */
import {initializeApp} from 'firebase/app';
import {initializeAuth,indexedDBLocalPersistence,browserLocalPersistence,connectAuthEmulator,onAuthStateChanged,GoogleAuthProvider,signInWithCredential,signOut} from 'firebase/auth';
import {isExactGuidanceRoute,ENABLE_FIRST_PARTY_GUIDANCE_ROUTE} from '../src/guidance-web/routePolicy';
const fixtureOrigin=location.origin;
if(!['http://127.0.0.1:4197','http://127.0.0.1:4198'].includes(fixtureOrigin)||!['/login/','/help/'].includes(location.pathname))throw Error('Local Auth emulator fixture only');
const app=initializeApp({apiKey:'fake-api-key',authDomain:'demo-own-guidance-auth-persistence.firebaseapp.com',projectId:'demo-own-guidance-auth-persistence'});
const auth=initializeAuth(app,{persistence:[indexedDBLocalPersistence,browserLocalPersistence]});
connectAuthEmulator(auth,'http://127.0.0.1:9197',{disableWarnings:true});
const state=document.getElementById('state')!,login=document.getElementById('login')!,other=document.getElementById('other')!,logout=document.getElementById('logout')!;
let epoch=0;
document.body.dataset.productionEligible=String(ENABLE_FIRST_PARTY_GUIDANCE_ROUTE||isExactGuidanceRoute(location.href,isSecureContext,window.top===window.self));
onAuthStateChanged(auth,async user=>{const generation=++epoch;state.dataset.uid='';state.dataset.provider='';state.dataset.phase='loading';if(!user){state.dataset.phase='signed-out';state.textContent='signed-out';return;}try{const token=await user.getIdTokenResult();if(epoch!==generation||auth.currentUser!==user)return;state.dataset.uid=user.uid;state.dataset.provider=token.signInProvider??'';state.dataset.phase='signed-in';state.textContent='signed-in';}catch{state.dataset.phase='error';state.textContent='error';}});
async function synthetic(subject:string,email:string){if(location.pathname!=='/login/')throw Error('No login action on help route');state.dataset.action='busy';try{const token=JSON.stringify({sub:subject,email,email_verified:true});await signInWithCredential(auth,GoogleAuthProvider.credential(token));state.dataset.action='done';}catch{state.dataset.action='error';}}
login.addEventListener('click',e=>{if(e.isTrusted)void synthetic('google-own-help-fixture','owner-fixture@example.invalid');});
other.addEventListener('click',e=>{if(e.isTrusted)void synthetic('google-own-help-other','other-fixture@example.invalid');});
logout.addEventListener('click',e=>{if(e.isTrusted)void signOut(auth);});
if(location.pathname==='/help/'){login.hidden=true;other.hidden=true;logout.hidden=true;}
