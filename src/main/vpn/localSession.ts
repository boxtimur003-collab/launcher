import {isUnsupportedXhttpProfile} from '../../shared/vpnJsonProfile';
import {decodeVpnRequest,type VpnSnapshot,type VpnLocalStatus,type VpnProfileCheck,type VpnRuntimeStatus,type VpnProxyAccess} from '../../shared/vpnLocalApi';
import {DEFAULT_ROUTING} from '../../shared/vpnPlan';
import {inspectVpnLink} from '../../shared/vpnPreview';
import {generateOfflineCoreConfig} from './coreConfig';
import {makeDormantWindowsProxy} from './windowsProxyRuntime';
import type {ProtectedVpnVault} from './vault';
type Reply={ok:true;data:VpnLocalStatus|VpnSnapshot|VpnProfileCheck|VpnRuntimeStatus|VpnProxyAccess}|{ok:false;error:string};
type ConsentAction='enable'|'add'|'remove'|'erase'|'connect'|'proxy-access';
type Caller={id:number;trusted:()=>boolean;foreground:()=>boolean;confirm:(op:ConsentAction)=>Promise<boolean>};
const error= (reason='Операция VPN недоступна или отменена.'):Reply=>({ok:false,error:reason});
/** Main-only session. No path, token, core start, network, export or secret logs. */
export class LocalVpnSession{
  private owner:number|null=null;
  private epoch=0;
  private busy=false;
  private vault:ProtectedVpnVault|null=null;
  private readonly runtime=makeDormantWindowsProxy();
  constructor(private readonly openVault:()=>Promise<ProtectedVpnVault>){}
  revoke():void{this.epoch++;this.owner=null;this.vault=null;void this.runtime.revoke().catch(()=>undefined);}
  private status(id:number):VpnLocalStatus{return {available:true,enabled:this.owner===id&&this.vault!==null};}
  private async snapshot(v:ProtectedVpnVault):Promise<VpnSnapshot>{return {profiles:await v.list(),routing:await v.routing()};}
  async handle(raw:unknown,caller:Caller):Promise<Reply>{
    try{
      if(!caller.trusted())return error();
      const request=decodeVpnRequest(raw);
      if(!request)return error('Данные VPN не прошли проверку.');
      if(request.op==='status')return {ok:true,data:this.status(caller.id)};
      if(request.op==='connection')return {ok:true,data:this.runtime.status()};
      if(request.op==='disconnect'){if(this.owner!==caller.id||!this.runtime.status().available)return error();await this.runtime.stop();return {ok:true,data:this.runtime.status()};}
      if(request.op==='disable'){this.revoke();return {ok:true,data:this.status(caller.id)};}
      if(this.busy)return error('Дождитесь завершения операции VPN.');
      this.busy=true;
      const epoch=this.epoch;
      const trusted=()=>this.epoch===epoch&&caller.trusted();
      const active=()=>trusted()&&this.owner===caller.id&&this.vault!==null;
      const focused=()=>trusted()&&caller.foreground();
      const writeAllowed=()=>active()&&focused();
      try{
        if(request.op==='enable'){
          if(active())return {ok:true,data:this.status(caller.id)};
          if(!focused()||!await caller.confirm('enable')||!focused())return error();
          const vault=await this.openVault();
          // The Windows factory has already verified OS encryption; each read/write rechecks availability.
          // Do not decrypt merely to enable. A corrupt file may still be explicitly erased.
          if(!focused())return error();
          this.vault=vault;this.owner=caller.id;
          return {ok:true,data:this.status(caller.id)};
        }
        if(!active()||!this.vault)return error();
        const vault=this.vault;
        if(request.op==='connect'){
          if(!this.runtime.status().available)return error('Подключение пока недоступно.');
          const plan=await vault.prepareProxy(request.id,writeAllowed);
          if(!writeAllowed())return error();
          await this.runtime.connect(plan,async()=>writeAllowed()&&await caller.confirm('connect')&&writeAllowed());
          return active()?{ok:true,data:this.runtime.status()}:error();
        }else if(request.op==='proxy-access'){
          if(!this.runtime.status().available||!writeAllowed()||!await caller.confirm('proxy-access')||!writeAllowed())return error();
          const access=this.runtime.credentials();return access?{ok:true,data:access}:error();
        }else if(request.op==='check'){
          const result=await vault.checkProfile(request.id,active);
          return active()?{ok:true,data:result}:error();
        }else if(!['idle','unavailable'].includes(this.runtime.status().state)){return error('Остановите локальный прокси перед изменением профилей.');
        }else if(request.op==='add'){
          if(isUnsupportedXhttpProfile(request.link))return error('XHTTP не поддерживается ядром sing-box 1.14.11.');
          const shape=inspectVpnLink(request.link);
          if(!shape.ok)return error('Формат ссылки не поддерживается.');
          // Do not save an unsupported single URI. HTTPS subscription remains encrypted and not fetched.
          if(shape.protocol!=='Подписка')try{generateOfflineCoreConfig(request.link,DEFAULT_ROUTING);}catch{return error('Формат ссылки не поддерживается проверенным ядром.');}
          if(!writeAllowed()||!await caller.confirm('add')||!writeAllowed())return error();
          await vault.add(request.link,writeAllowed);
        }else if(request.op==='remove'){
          if(!writeAllowed()||!await caller.confirm('remove')||!writeAllowed())return error();
          await vault.remove(request.id,writeAllowed);
        }else if(request.op==='erase'){
          if(!writeAllowed()||!await caller.confirm('erase')||!writeAllowed())return error();
          await vault.eraseAll(writeAllowed);
        }else if(request.op==='routing'){
          if(!writeAllowed())return error();
          await vault.setRouting(request.routing,writeAllowed);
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
