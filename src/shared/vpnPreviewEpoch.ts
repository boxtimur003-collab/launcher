/** Read-only renderer visibility only. The native account-verified IPC is still unavailable.
 * Reset failure latches the optional VPN UI closed without blocking ordinary authentication.
 * Do not use this class as a VPN lease or runtime authorization. */
export class VpnPreviewEpoch<T extends object>{
 private epoch=0;
 private gatePreviewOpen=false;
 private observed:T|null=null;
 private blocked=false;
 revision():number{return this.epoch;}
 visible():boolean{return this.gatePreviewOpen&&!this.blocked;}
 reset(revoke:()=>boolean):boolean{
  this.epoch++;this.gatePreviewOpen=false;this.observed=null;
  try{if(revoke()!==true)this.blocked=true;}catch{this.blocked=true;}
  return !this.blocked;
 }
 begin(user:T,current:T|null,revoke:()=>boolean):number|null{
  if(user!==current||!this.reset(revoke))return null;
  this.observed=user;return this.epoch;
 }
 complete(user:T,current:T|null,revision:number):boolean{
  if(this.blocked||revision!==this.epoch||this.observed!==user||current!==user)return false;
  this.gatePreviewOpen=true;return true;
 }
}
