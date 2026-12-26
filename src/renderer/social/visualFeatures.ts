import {onValue,ref,set} from 'firebase/database';
import {auth,rtdb} from './firebase';
import {VISUAL_FEATURE_ROLLOUT_READY,watchVisualFeatureLeaves,writeVisualFeature,type VisualFeatureKey} from '../../../web/assets/global-visual-features.mjs';
export function watchVisualFeatures():()=>void {
  if(!VISUAL_FEATURE_ROLLOUT_READY)return ()=>{};
  return watchVisualFeatureLeaves((path,accept,reject)=>onValue(ref(rtdb,path),s=>accept(s.val()),reject));
}
export function saveVisualFeature(key:VisualFeatureKey,value:boolean):Promise<void>{
  return writeVisualFeature(()=>auth.currentUser,key,value,(path,next)=>set(ref(rtdb,path),next));
}
