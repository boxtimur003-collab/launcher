/** Shared presentation only. Production rollout requires separate verified narrow RTDB rules. */
export const VISUAL_FEATURE_PATH='visualFeatures';
export const VISUAL_FEATURE_KEYS=Object.freeze(['holidayGarland','servicePreview']);
// Explicit build-time rollout gate. Never derive activation from remote/client input.
export const VISUAL_FEATURE_ROLLOUT_READY=false;
const defaults={holidayGarland:true,servicePreview:true};
export function visualFeatureOwner(user){return !!user?.uid&&user.email==='boxtimur003@gmail.com'&&user.emailVerified===true;}
// Isolated store factory for synthetic rollout verification; cannot enable the production singleton.
export function createVisualFeatureStore(enabled){
  let snapshot=Object.freeze({...defaults,loaded:false,connected:false});
  const listeners=new Set(),loadedKeys=new Set();
  function publish(next){
    if(!enabled||Object.keys(next).every(key=>snapshot[key]===next[key]))return;
    snapshot=Object.freeze(next);for(const listener of listeners)listener();
  }
  function visualFeatures(){return snapshot;}
  function subscribeVisualFeatures(listener){listeners.add(listener);return()=>listeners.delete(listener);}
  function acceptVisualFeature(key,value){
    if(!enabled||!VISUAL_FEATURE_KEYS.includes(key))return;
    if(value!==null&&typeof value!=='boolean'){visualFeatureReadError(key);return;}
    loadedKeys.add(key);
    publish({...snapshot,[key]:value!==false,loaded:loadedKeys.size===VISUAL_FEATURE_KEYS.length});
  }
  function visualFeatureReadError(key){if(!enabled)return;loadedKeys.delete(key);publish({...snapshot,loaded:false});}
  // Batch helper for fixtures only; production subscriptions use two exact leaf paths.
  function acceptVisualFeatures(value){
    if(!enabled)return;
    for(const key of VISUAL_FEATURE_KEYS)loadedKeys.add(key);
    publish({...snapshot,holidayGarland:value?.holidayGarland===false?false:true,servicePreview:value?.servicePreview===false?false:true,loaded:true});
  }
  function visualFeaturesReadError(){if(!enabled)return;loadedKeys.clear();publish({...snapshot,loaded:false});}
  function setVisualFeaturesConnected(value){publish({...snapshot,connected:value===true});}
  async function writeVisualFeature(getUser,key,value,setValue){
    if(!enabled||!VISUAL_FEATURE_KEYS.includes(key)||typeof value!=='boolean'||!visualFeatureOwner(getUser())||!snapshot.loaded||!snapshot.connected)throw Error('Настройка недоступна');
    await setValue(VISUAL_FEATURE_PATH+'/'+key,value);
  }
  return Object.freeze({visualFeatures,subscribeVisualFeatures,acceptVisualFeature,visualFeatureReadError,acceptVisualFeatures,visualFeaturesReadError,setVisualFeaturesConnected,writeVisualFeature});
}
export const {visualFeatures,subscribeVisualFeatures,acceptVisualFeature,visualFeatureReadError,acceptVisualFeatures,visualFeaturesReadError,setVisualFeaturesConnected,writeVisualFeature}=createVisualFeatureStore(VISUAL_FEATURE_ROLLOUT_READY);
