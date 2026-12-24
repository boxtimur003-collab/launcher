import {onValue,ref,set} from 'firebase/database';
import {auth,rtdb} from './firebase';
import {VISUAL_FEATURE_ROLLOUT_READY,VISUAL_FEATURE_PATH,VISUAL_FEATURE_KEYS,acceptVisualFeature,visualFeatureReadError,visualFeaturesReadError,setVisualFeaturesConnected,writeVisualFeature,type VisualFeatureKey} from '../../../web/assets/global-visual-features.mjs';
export function watchVisualFeatures():()=>void {
  if(!VISUAL_FEATURE_ROLLOUT_READY)return ()=>{};
  visualFeaturesReadError();
  const off=VISUAL_FEATURE_KEYS.map(key=>onValue(ref(rtdb,VISUAL_FEATURE_PATH+'/'+key),s=>acceptVisualFeature(key,s.val()),()=>visualFeatureReadError(key)));
  const offConnection=onValue(ref(rtdb,'.info/connected'),s=>setVisualFeaturesConnected(s.val()),()=>setVisualFeaturesConnected(false));
  return ()=>{off.forEach(stop=>stop());offConnection();visualFeaturesReadError();setVisualFeaturesConnected(false);};
}
export function saveVisualFeature(key:VisualFeatureKey,value:boolean):Promise<void>{
  return writeVisualFeature(()=>auth.currentUser,key,value,(path,next)=>set(ref(rtdb,path),next));
}
