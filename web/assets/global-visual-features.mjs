/** Shared presentation only. Production rollout requires separate verified narrow RTDB rules. */
export const VISUAL_FEATURE_PATH='visualFeatures';
export const VISUAL_FEATURE_KEYS=Object.freeze(['holidayGarland','servicePreview']);
// STAGED ACTIVATION ONLY: merge this version after the exact approved Google-owner
// RTDB rules have been deployed AND both public leaf reads verified live. Neither
// a connection event nor this flag grants authority; the server always decides.
export const VISUAL_FEATURE_ROLLOUT_READY=true;
const defaults={holidayGarland:true,servicePreview:true};
const uidOk=uid=>typeof uid==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(uid)&&uid!=='timor-worker-v1';
export function visualFeatureOwner(user){return uidOk(user?.uid)&&user.email==='boxtimur003@gmail.com'&&user.emailVerified===true;}
/** Client-side eligibility check for the strict Google-only server rule. No token
 * is stored or logged. This is not an authorization receipt from the server. */
export async function visualFeatureGoogleOwner(user){
  if(!visualFeatureOwner(user)||typeof user.getIdTokenResult!=='function')return false;
  try{
    const result=await user.getIdTokenResult(),claims=result?.claims;
    return visualFeatureOwner(user)&&claims?.sub===user.uid&&claims.email===user.email&&claims.email_verified===true&&
      result.signInProvider==='google.com'&&claims.firebase?.sign_in_provider==='google.com'&&claims.timorWorker!==true;
  }catch{return false;}
}
// Isolated store factory for synthetic rollout verification; cannot enable the production singleton.
export function createVisualFeatureStore(enabled,requireGoogle=false){
  let snapshot=Object.freeze({...defaults,loaded:false,connected:false}),connectionRevision=0,writing=false;
  const listeners=new Set(),loadedKeys=new Set();
  function publish(next){
    if(!enabled||Object.keys(next).every(key=>snapshot[key]===next[key]))return;
    snapshot=Object.freeze(next);for(const listener of listeners)try{listener();}catch{/* one observer cannot block another */}
  }
  function visualFeatures(){return snapshot;}
  function subscribeVisualFeatures(listener){listeners.add(listener);return()=>listeners.delete(listener);}
  function acceptVisualFeature(key,value){
    if(!enabled||!VISUAL_FEATURE_KEYS.includes(key)||(requireGoogle&&!snapshot.connected))return;
    if(value!==null&&typeof value!=='boolean'){visualFeatureReadError(key);return;}
    if(snapshot.connected)loadedKeys.add(key);
    publish({...snapshot,[key]:value!==false,loaded:snapshot.connected&&loadedKeys.size===VISUAL_FEATURE_KEYS.length});
  }
  function visualFeatureReadError(key){if(!enabled)return;loadedKeys.delete(key);publish({...snapshot,loaded:false});}
  // Batch helper for fixtures only; production subscriptions use two exact leaf paths.
  function acceptVisualFeatures(value){
    if(!enabled||requireGoogle)return;
    if(value!==null&&(!value||typeof value!=='object'||Array.isArray(value)||VISUAL_FEATURE_KEYS.some(key=>Object.hasOwn(value,key)&&value[key]!==null&&typeof value[key]!=='boolean'))){visualFeaturesReadError();return;}
    if(snapshot.connected)for(const key of VISUAL_FEATURE_KEYS)loadedKeys.add(key);
    publish({...snapshot,holidayGarland:value?.holidayGarland===false?false:true,servicePreview:value?.servicePreview===false?false:true,loaded:snapshot.connected&&loadedKeys.size===VISUAL_FEATURE_KEYS.length});
  }
  function visualFeaturesReadError(){if(!enabled)return;loadedKeys.clear();publish({...snapshot,loaded:false});}
  function setVisualFeaturesConnected(value){
    if(!enabled)return;
    const connected=value===true;if(snapshot.connected===connected)return;
    connectionRevision++;loadedKeys.clear();
    // Display may keep the last values, but every new connection must receive
    // both exact leaf observations before accepting another write.
    publish({...snapshot,connected,loaded:false});
  }
  async function writeVisualFeature(getUser,key,value,setValue){
    if(!enabled||writing||!VISUAL_FEATURE_KEYS.includes(key)||typeof value!=='boolean'||!snapshot.loaded||!snapshot.connected)throw Error('Настройка недоступна');
    const owner=getUser(),ownerUid=owner?.uid,revision=connectionRevision;
    if(!visualFeatureOwner(owner))throw Error('Настройка недоступна');
    const currentLease=()=>{const current=getUser();return current===owner&&current?.uid===ownerUid&&visualFeatureOwner(current)&&connectionRevision===revision&&snapshot.loaded&&snapshot.connected;};
    writing=true;
    try{
      if(requireGoogle&&!await visualFeatureGoogleOwner(owner))throw Error('Для изменения нужен вход через Google владельца.');
      if(!currentLease())throw Error('Подключение или аккаунт изменились.');
      await setValue(VISUAL_FEATURE_PATH+'/'+key,value);
      // Do not claim a delayed acknowledgement after sign-out/account switch,
      // a replaced auth session or an intervening network loss. A previous write
      // might have reached the server; do not retry automatically.
      if(!currentLease())throw Error('Подтверждение настройки потеряно');
    }finally{writing=false;}
  }
  return Object.freeze({visualFeatures,subscribeVisualFeatures,acceptVisualFeature,visualFeatureReadError,acceptVisualFeatures,visualFeaturesReadError,setVisualFeaturesConnected,writeVisualFeature});
}
const productionStore=createVisualFeatureStore(VISUAL_FEATURE_ROLLOUT_READY,true);
export const {visualFeatures,subscribeVisualFeatures,acceptVisualFeature,visualFeatureReadError,acceptVisualFeatures,visualFeaturesReadError,setVisualFeaturesConnected,writeVisualFeature}=productionStore;

/** Each connection owns precisely two leaf listeners. Unsubscribe and invalidate their
 * generation on disconnect, including callbacks already queued by the previous source.
 * Connection events are not by themselves a trusted backend authorization. */
function bindVisualFeatureWatch(store,subscribe){
  let closed=false,connected=false,generation=0,leaves=[];
  const pause=()=>{
    connected=false;generation++;
    const active=leaves;leaves=[];
    for(const stop of active)try{stop();}catch{/* old callbacks are generation-gated */}
    store.setVisualFeaturesConnected(false);store.visualFeaturesReadError();
  };
  const connection=value=>{
    if(closed)return;
    if(value!==true){pause();return;}
    if(connected)return;
    connected=true;const epoch=++generation;store.setVisualFeaturesConnected(true);
    for(const key of VISUAL_FEATURE_KEYS){
      if(closed||!connected||generation!==epoch)break;
      try{
        const stop=subscribe(VISUAL_FEATURE_PATH+'/'+key,
          data=>{if(!closed&&connected&&generation===epoch)store.acceptVisualFeature(key,data);},
          ()=>{if(!closed&&connected&&generation===epoch)store.visualFeatureReadError(key);});
        if(closed||!connected||generation!==epoch){try{stop();}catch{}}
        else leaves.push(stop);
      }catch{if(!closed&&connected&&generation===epoch)store.visualFeatureReadError(key);}
    }
  };
  let offConnection=()=>{};
  try{offConnection=subscribe('.info/connected',connection,()=>connection(false));}
  catch{pause();}
  return ()=>{if(closed)return;closed=true;pause();try{offConnection();}catch{}};
}
export function watchVisualFeatureLeaves(subscribe){
  if(!VISUAL_FEATURE_ROLLOUT_READY)return ()=>{};
  return bindVisualFeatureWatch(productionStore,subscribe);
}
/** Offline fixture only. Never import this helper from a production entry. */
export function watchVisualFeatureLeavesFixture(store,subscribe){return bindVisualFeatureWatch(store,subscribe);}
