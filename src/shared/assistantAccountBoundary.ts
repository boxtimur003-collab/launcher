/** Renderer-only gate for a local optional helper, not Firebase authorization.
 * A pending reset hides the helper immediately; any timeout/failure keeps it
 * blocked for this renderer lifetime. Ordinary login/logout may continue. */
export const ASSISTANT_ACCOUNT_RESET_TIMEOUT_MS=3000;
export class AssistantAccountBoundary{
 private pending=0;
 private blocked=false;
 private readonly listeners=new Set<()=>void>();
 constructor(private readonly limitMs=ASSISTANT_ACCOUNT_RESET_TIMEOUT_MS){}
 ready():boolean{return !this.blocked&&this.pending===0;}
 subscribe(listener:()=>void):()=>void{this.listeners.add(listener);return()=>this.listeners.delete(listener);}
 private changed(before:boolean):void{if(before!==this.ready())for(const listener of this.listeners)try{listener();}catch{/* optional UI listener cannot block ordinary auth */}}
 async reset(start:()=>Promise<void>):Promise<void>{
  const before=this.ready();this.pending++;this.changed(before);
  let timer:ReturnType<typeof setTimeout>|undefined;
  const deadline=new Promise<never>((_,reject)=>{timer=setTimeout(()=>reject(new Error('Local assistant reset timeout')),this.limitMs);});
  // Both rejection paths are observed even if the native IPC settles late.
  // Never restore readiness on its eventual result after a timeout.
  try{await Promise.race([Promise.resolve().then(start),deadline]);}
  catch{this.blocked=true;}
  finally{clearTimeout(timer);const prior=this.ready();this.pending--;this.changed(prior);}
 }
}
