/** One terminal startup generation. A timeout/cancel never means an underlying async task ended.
 * Track the original task before it can acquire a lease or spawn; only actual settlement drains it. */
export class VpnTerminalScope {
  private readonly controller=new AbortController();
  private readonly pending=new Set<Promise<unknown>>();
  get signal():AbortSignal{return this.controller.signal;}
  cancel():void{this.controller.abort();}
  assertActive():void{if(this.signal.aborted)throw new Error('Операция VPN отменена.');}
  get unsettled():boolean{return this.pending.size>0;}
  async settle():Promise<void>{await Promise.allSettled([...this.pending]);}
  run<T>(task:(signal:AbortSignal)=>Promise<T>,limitMs:number):Promise<T>{
    this.assertActive();
    const underlying=Promise.resolve().then(()=>{this.assertActive();return task(this.signal);});
    this.pending.add(underlying);
    void underlying.then(()=>this.pending.delete(underlying),()=>this.pending.delete(underlying));
    return new Promise<T>((resolve,reject)=>{
      const finish=()=>{clearTimeout(timer);this.signal.removeEventListener('abort',cancelled);};
      const cancelled=()=>{finish();reject(new Error('Операция VPN отменена или превысила время ожидания.'));};
      const timer=setTimeout(()=>this.cancel(),limitMs);
      this.signal.addEventListener('abort',cancelled,{once:true});
      // Even if outward request rejected, underlying remains tracked until its real settlement.
      void underlying.then(value=>{finish();if(this.signal.aborted)reject(new Error('Операция VPN отменена.'));else resolve(value);},()=>{finish();reject(new Error('Операция VPN недоступна.'));});
    });
  }
}
