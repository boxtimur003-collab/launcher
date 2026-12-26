export type VisualFeatureKey='holidayGarland'|'servicePreview';
export type VisualFeatures=Readonly<{holidayGarland:boolean;servicePreview:boolean;loaded:boolean;connected:boolean}>;
export const VISUAL_FEATURE_PATH:string;
export const VISUAL_FEATURE_KEYS:readonly VisualFeatureKey[];
export function visualFeatures():VisualFeatures;
export function subscribeVisualFeatures(listener:()=>void):()=>void;
export function acceptVisualFeature(key:VisualFeatureKey,value:unknown):void;
export function visualFeatureReadError(key:VisualFeatureKey):void;
export function acceptVisualFeatures(value:unknown):void;
export function visualFeaturesReadError():void;
export function setVisualFeaturesConnected(value:unknown):void;
export function visualFeatureOwner(user:{uid?:string;email?:string|null;emailVerified?:boolean}|null|undefined):boolean;
export function writeVisualFeature(getUser:()=>{uid?:string;email?:string|null;emailVerified?:boolean}|null|undefined,key:VisualFeatureKey,value:boolean,setValue:(path:string,value:boolean)=>Promise<void>):Promise<void>;
export const VISUAL_FEATURE_ROLLOUT_READY:boolean;
export function createVisualFeatureStore(enabled:boolean):Readonly<{
  visualFeatures:typeof visualFeatures;
  subscribeVisualFeatures:typeof subscribeVisualFeatures;
  acceptVisualFeature:typeof acceptVisualFeature;
  visualFeatureReadError:typeof visualFeatureReadError;
  acceptVisualFeatures:typeof acceptVisualFeatures;
  visualFeaturesReadError:typeof visualFeaturesReadError;
  setVisualFeaturesConnected:typeof setVisualFeaturesConnected;
  writeVisualFeature:typeof writeVisualFeature;
}>;

export type VisualFeatureSubscribe=(path:string,onValue:(value:unknown)=>void,onError:()=>void)=>()=>void;
export function watchVisualFeatureLeaves(subscribe:VisualFeatureSubscribe):()=>void;
export function watchVisualFeatureLeavesFixture(store:ReturnType<typeof createVisualFeatureStore>,subscribe:VisualFeatureSubscribe):()=>void;
