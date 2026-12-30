
/** Synthetic standalone UI fixture, not a Firebase implementation. No tokens,
 * credentials, endpoint, native session, or network. Never bundled in product. */
const key='timor.qa.synthetic-profile-v1';
const record='synthetic-profile-only';
if(localStorage.getItem(key)!==record)throw new Error('QA fixture was not explicitly seeded');
const uid='qa-synthetic-ui-only';
const user=Object.freeze({
 uid,email:'fixture@example.invalid',emailVerified:false,
 getIdTokenResult:async()=>({claims:{email:'fixture@example.invalid',email_verified:false}})
});
export const auth=Object.freeze({currentUser:user,app:{options:{}}});
export const db=Object.freeze({fixture:'firestore'}),rtdb=Object.freeze({fixture:'rtdb'});
const defer=(cb,value)=>{let active=true;queueMicrotask(()=>{if(active)cb(value)});return ()=>{active=false}};
export const onAuthStateChanged=(_a,cb)=>{console.log('QA_LOCAL_PROFILE_CALLBACK');return defer(cb,user)};
export const onIdTokenChanged=onAuthStateChanged;
const snap=value=>({val:()=>value,exists:()=>value!==null&&value!==undefined,child:()=>snap(null),forEach:()=>false});
const makeRef=(kind,args)=>{const path=args.slice(1).map(String).join('/');return {kind,path,key:path.split('/').at(-1)}};
export const ref=(...args)=>makeRef('rtdb',args);
export const doc=(...args)=>makeRef('doc',args);
export const collection=(...args)=>makeRef('collection',args);
export const query=x=>x;
export const limit=()=>null,limitToLast=()=>null,orderBy=()=>null,where=()=>null;
function readR(x){if(x.path==='.info/serverTimeOffset')return 0;if(x.path==='.info/connected')return false;if(x.path==='gate/probe')return true;return null}
export const onValue=(x,cb)=>defer(cb,snap(readR(x)));
export const get=async x=>snap(readR(x));
function readF(x){
 const profile=x.kind==='doc'&&x.path==='users/'+uid?{name:'QA Fixture'}:null;
 return {exists:()=>profile!==null,data:()=>profile??undefined,docs:[],empty:true,size:0,docChanges:()=>[]}
}
export const getDoc=async x=>readF(x),getDocFromServer=getDoc;
export const onSnapshot=(x,cb)=>defer(cb,readF(x));
export const onChildAdded=()=>()=>{},onChildChanged=onChildAdded,onChildRemoved=onChildAdded;
export const serverTimestamp=()=>0;
export const set=async(x,value)=>{if(x.path!=='allow/'+uid||!value||Object.keys(value).length!==0)throw new Error('QA fixture forbids write');};
export const goOffline=()=>{},goOnline=()=>{},disableNetwork=async()=>{},enableNetwork=async()=>{};
