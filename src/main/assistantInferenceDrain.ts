import type {LocalPlannerRunner} from './buildAssistant';
/** A rejected cleanup/termination cannot silently become an available model. */
export const ASSISTANT_DRAIN_FAILURE='Не удалось подтвердить остановку или закрытие ресурсов локальной модели. Новые запуски заблокированы до перезапуска лаунчера; файл модели не изменялся помощником.';
export class AssistantCleanupFailure extends Error{
 constructor(){super(ASSISTANT_DRAIN_FAILURE);this.name='AssistantCleanupFailure';}
}
/** Main-process barrier shared by both RAM proposals and crash inference. The
 * caller's STOP/timeout may reject its result immediately; only the underlying
 * runner's actual settlement (including staging cleanup) releases this lease.
 * Account/view switches must not reset it. Failed disposal latches for process life. */
export class AssistantInferenceDrain{
 private token:symbol|null=null;
 private failedCleanup=false;
 get pending():boolean{return this.token!==null;}
 get failed():boolean{return this.failedCleanup;}
 assertReady():void{
  if(this.failedCleanup)throw new AssistantCleanupFailure();
  if(this.token)throw new Error('Предыдущая локальная модель ещё останавливается и закрывает свои ресурсы.');
 }
 wrap(runner:LocalPlannerRunner):LocalPlannerRunner{
  return {generate:(prompt,signal)=>this.run(()=>runner.generate(prompt,signal)),stop:()=>{
   try{runner.stop();}catch{this.failedCleanup=true;}
  }};
 }
 private run(start:()=>Promise<string>):Promise<string>{
  try{this.assertReady();}catch(error){return Promise.reject(error);}
  const token=Symbol('assistant-inference');this.token=token;
  let work:Promise<string>;
  try{work=Promise.resolve(start());}catch(error){work=Promise.reject(error);}
  const finish=(error?:unknown)=>{
   if(error instanceof AssistantCleanupFailure)this.failedCleanup=true;
   if(this.token===token)this.token=null;
  };
  // Observe the true runner promise even if the caller's Promise.race has
  // already rejected on cancellation. No retry or queued inference is created.
  void work.then(()=>finish(),finish);
  return work;
 }
}
