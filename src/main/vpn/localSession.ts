import {decodeVpnRequest,type VpnSnapshot,type VpnLocalStatus} from '../../shared/vpnLocalApi';
import {DEFAULT_ROUTING} from '../../shared/vpnPlan';
import {inspectVpnLink} from '../../shared/vpnPreview';
import {generateOfflineCoreConfig} from './coreConfig';
import type {ProtectedVpnVault} from './vault';
type Reply={ok:true;data:VpnLocalStatus|VpnSnapshot}|{ok:false;error:string};
type ConsentAction='enable'|'add'|'remove'|'erase';
type Caller={id:number;trusted:()=>boolean;confirm:(op:ConsentAction)=>Promise<boolean>};
const error= (reason='Операция VPN недоступна или отменена.'):Reply=>({ok:false,error:reason});
/** Main-only session. No path, token, core start, network, export or secret logs. */
export class LocalVpnSession{
  private owner:number|null=null;
  private epoch=0;
  private busy=false;
  private vault:ProtectedVpnVault|null=null;
  constructor(private readonly openVault:()=>Promise<ProtectedVpnVault>){}
  revoke():void{this.epoch++;this.owner=null;this.vault=null;}
  private status(id:number):VpnLocalStatus{return {available:true,enabled:this.owner===id&&this.vault!==null};}
  private async snapshot(v:ProtectedVpnVault):Promise<VpnSnapshot>{return {profiles:await v.list(),routing:await v.routing()};}
  async handle(raw:unknown,caller:Caller):Promise<Reply>{
    try{
      if(!caller.trusted())return error();
      const request=decodeVpnRequest(raw);
      if(!request)return error('Данные VPN не прошли проверку.');
      if(request.op==='status')return {ok:true,data:this.status(caller.id)};
      if(request.op==='disable'){this.revoke();return {ok:true,data:this.status(caller.id)};}
      if(this.busy)return error('Дождитесь завершения операции VPN.');
      this.busy=true;
      const epoch=this.epoch;
      const trusted=()=>this.epoch===epoch&&caller.trusted();
      const active=()=>trusted()&&this.owner===caller.id&&this.vault!==null;
      try{
        if(request.op==='enable'){
          if(active())return {ok:true,data:this.status(caller.id)};
          if(!await caller.confirm('enable')||!trusted())return error();
          const vault=await this.openVault();
          // The Windows factory has already verified OS encryption; each read/write rechecks availability.
          // Do not decrypt merely to enable. A corrupt file may still be explicitly erased.
          if(!trusted())return error();
          this.vault=vault;this.owner=caller.id;
          return {ok:true,data:this.status(caller.id)};
        }
        if(!active()||!this.vault)return error();
        const vault=this.vault;
        if(request.op==='add'){
          const shape=inspectVpnLink(request.link);
          if(!shape.ok)return error('Формат ссылки не поддерживается.');
          // Do not save an unsupported single URI. HTTPS subscription remains encrypted and not fetched.
          if(shape.protocol!=='Подписка')try{generateOfflineCoreConfig(request.link,DEFAULT_ROUTING);}catch{return error('Формат ссылки не поддерживается проверенным ядром.');}
          if(!await caller.confirm('add')||!active())return error();
          await vault.add(request.link,active);
        }else if(request.op==='remove'){
          if(!await caller.confirm('remove')||!active())return error();
          await vault.remove(request.id,active);
        }else if(request.op==='erase'){
          if(!await caller.confirm('erase')||!active())return error();
          await vault.eraseAll(active);
        }else if(request.op==='routing'){
          if(!active())return error();
          await vault.setRouting(request.routing,active);
        }
        if(!active())return error();
        const snap=await this.snapshot(vault);
        return active()?{ok:true,data:snap}:error();
      }finally{this.busy=false;}
    }catch{
      // Do not serialize error or raw request, even if a cipher/decode throws sensitive text.
      return error('Защищённое хранилище VPN недоступно или операция отменена.');
    }
  }
}
