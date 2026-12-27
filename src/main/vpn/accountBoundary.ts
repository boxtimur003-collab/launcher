/** Main-process boundary. No cloud identity, token, or profile data is passed through reset.
 * Ready acknowledgement never enables a vault; it only permits a new native confirmation. */
export class VpnAccountBoundary{
  private phase:'initial'|'locked'|'ready'='initial';
  private revision=0;
  constructor(private readonly invalidate:()=>void){}
  reset():void{this.revision++;this.phase='locked';this.invalidate();}
  acknowledge():boolean{
    if(this.phase!=='locked')return false;
    this.invalidate();this.phase='ready';return true;
  }
  ready():boolean{return this.phase==='ready';}
  capture():number{return this.revision;}
  current(revision:number):boolean{return this.ready()&&this.revision===revision;}
}
export function isVpnForeground(value:{tracked:boolean;current:boolean;visible:boolean;focused:boolean;minimized:boolean;destroyed:boolean}):boolean{
  return value.tracked&&value.current&&value.visible&&value.focused&&!value.minimized&&!value.destroyed;
}
