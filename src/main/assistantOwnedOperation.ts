/** Electron renderer IPC may never settle after its owned window is destroyed.
 * Settle the caller on explicit cancellation/destruction; never accept a late
 * result or leave the losing rejection unobserved. Native cleanup is separate. */
export interface AssistantOwnedBoundary {dead():boolean;subscribe(closed:()=>void):()=>void}
const cancelled=()=>new Error('ИИ остановлен.');
export function awaitAssistantOwnedOperation<T>(signal:AbortSignal,boundary:AssistantOwnedBoundary,start:()=>Promise<T>):Promise<T>{
 return new Promise<T>((resolve,reject)=>{
  let settled=false;let unsubscribe:()=>void=()=>undefined;
  const dead=()=>{try{return signal.aborted||boundary.dead();}catch{return true;}};
  const cleanup=()=>{signal.removeEventListener('abort',abort);try{unsubscribe();}catch{/* owned emitter may already be destroyed */}};
  const finish=(error:unknown,value?:T)=>{if(settled)return;settled=true;cleanup();if(error!==undefined)reject(error);else resolve(value as T);};
  const abort=()=>finish(cancelled());
  if(dead()){abort();return;}
  signal.addEventListener('abort',abort,{once:true});
  try{const remove=boundary.subscribe(abort);unsubscribe=()=>{remove();};}
  catch(error){finish(error);return;}
  // A close/abort can fire during subscription; remove the now-installed listener.
  if(settled){cleanup();return;}
  if(dead()){abort();return;}
  // Attach BOTH handlers before the operation starts, so a late reject after
  // cancellation cannot turn into an unhandled rejection.
  void Promise.resolve().then(()=>{if(settled||dead())throw cancelled();return start();}).then(
   value=>{if(dead())abort();else finish(undefined,value);},
   error=>finish(error===undefined?cancelled():error),
  );
 });
}

// Native helper execFile has its own 30s command timeout. The outer staged-file
// deadline must allow that bounded operation plus local identity verification;
// it is NOT used for renderer IPC, stream drain, or session-storage cleanup.
export const ASSISTANT_NATIVE_DISPOSAL_DEADLINE_MS=35_000;

/** Bound cleanup only. A timeout is a failure, never proof of disposal. The caller
 * must latch against further inference; a late completion/rejection is observed. */
export class AssistantCleanupTimeout extends Error{
 constructor(){super('Не подтверждено завершение очистки локальной модели.');this.name='AssistantCleanupTimeout';}
}
export async function awaitAssistantCleanupStep<T>(start:()=>T|Promise<T>,limitMs=4000):Promise<T>{
 let timer:ReturnType<typeof setTimeout>|undefined;
 const timeout=new Promise<never>((_,reject)=>{timer=setTimeout(()=>reject(new AssistantCleanupTimeout()),limitMs);});
 try{return await Promise.race([Promise.resolve().then(start),timeout]);}finally{clearTimeout(timer);}
}
