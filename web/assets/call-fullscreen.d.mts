export interface CallFullscreenController { toggle():Promise<void>;dispose():void }
export function createCallFullscreen(doc:Document,onChange?:(active:boolean)=>void,onError?:()=>void):CallFullscreenController;
