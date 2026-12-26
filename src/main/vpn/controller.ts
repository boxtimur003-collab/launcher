import {validateVpnPlan,type VpnPlan} from '../../shared/vpnPlan';

/** A test-only adapter contract. No production process factory, shell, binary, networking or route mutations. */
export interface SyntheticChild{
  ready:Promise<void>;
  exited:Promise<void>;
  stop():void;
  kill():void;
  // Must release any resources allocated by an eventual adapter. For now synthetic only.
  cleanup():void;
}
export interface SyntheticAdapter{ start(plan:VpnPlan):SyntheticChild; }
type State='disabled'|'idle'|'consent'|'starting'|'active-test'|'stopping'|'blocked';
type Running={child:SyntheticChild;exited:Promise<void>;cleanup:()=>boolean;};
function deadline<T>(task:Promise<T>,ms:number):Promise<boolean>{
  return new Promise(resolve=>{const timer=setTimeout(()=>resolve(false),ms);void task.then(()=>{clearTimeout(timer);resolve(true);},()=>{clearTimeout(timer);resolve(false);});});
}
/** Explicitly enabled, synthetic only. A blocked cleanup can never be reported as disconnected. */
export class VpnLifecycleLab{
  private enabled=false;
  private state:State='disabled';
  private generation=0;
  private running:Running|null=null;
  private stopping:Promise<boolean>|null=null;
  constructor(private readonly adapter:SyntheticAdapter,private readonly timeoutMs=1500){}
  status():State{return this.state;}
  enableForTest():void{if(this.state==='disabled'){this.enabled=true;this.state='idle';}}
  async connect(raw:unknown,consent:()=>Promise<boolean>):Promise<boolean>{
    const plan=validateVpnPlan(raw);
    if(!plan||!this.enabled||this.state!=='idle')return false;
    const generation=++this.generation;this.state='consent';
    let allowed=false;
    try{allowed=await consent();}catch{/* no consent */}
    if(generation!==this.generation||!this.enabled)return false;
    if(!allowed){this.state='idle';return false;}
    this.state='starting';
    let r:Running;
    try{
      const child=this.adapter.start(plan);
      let cleaned=false;
      r={child,exited:child.exited,cleanup:()=>{if(cleaned)return true;try{child.cleanup();cleaned=true;return true;}catch{return false;}}};
      this.running=r;
      // Exit while ready or active. Cleanup is idempotent and all errors stay generic.
      void child.exited.then(()=>{if(this.running===r&&!this.stopping)void this.stop();},
        ()=>{if(this.running===r&&!this.stopping)void this.stop();});
    }catch{this.state=this.enabled?'idle':'disabled';return false;}
    const ready=await deadline(r.child.ready,this.timeoutMs);
    if(!ready||generation!==this.generation||this.running!==r){if(this.running===r)await this.stop();return false;}
    if(this.state!=='starting')return false;
    this.state='active-test';return true;
  }
  stop():Promise<boolean>{
    if(this.stopping)return this.stopping;
    ++this.generation;
    const r=this.running;
    if(!r){this.state=this.enabled?'idle':'disabled';return Promise.resolve(true);}
    this.state='stopping';
    // Schedule after assigning stopping so synchronous exit callbacks cannot race with cleanup.
    this.stopping=Promise.resolve().then(async()=>{
      try{r.child.stop();}catch{/* escalate inside adapter */}
      let ended=await deadline(r.exited,this.timeoutMs);
      if(!ended){try{r.child.kill();}catch{/* report blocked */}ended=await deadline(r.exited,this.timeoutMs);}
      const cleaned=r.cleanup();
      if(!ended||!cleaned){this.state='blocked';return false;}
      if(this.running===r)this.running=null;
      this.state=this.enabled?'idle':'disabled';return true;
    }).finally(()=>{this.stopping=null;});
    return this.stopping;
  }
  revoke():Promise<boolean>{this.enabled=false;return this.stop();}
}
