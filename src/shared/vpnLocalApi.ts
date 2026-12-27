import {exactObject,validateRouting,type VpnProfileMeta,type VpnRouting} from './vpnPlan';
export type VpnSnapshot={profiles:VpnProfileMeta[];routing:VpnRouting};
export type VpnProfileCheck={status:'validated-offline'|'subscription-unavailable'};
export type VpnRuntimeStatus={available:boolean;state:'unavailable'|'idle'|'consent'|'starting'|'local-listener'|'stopping'|'blocked'};
export type VpnProxyAccess={host:'127.0.0.1';port:number;username:string;password:string};
export type VpnLocalStatus={available:boolean;enabled:boolean};
export type VpnLocalRequest=
  | {op:'status'|'enable'|'disable'|'snapshot'|'erase'|'connection'|'disconnect'|'proxy-access'}
  | {op:'add';link:string}
  | {op:'remove'|'check'|'connect';id:string}
  | {op:'routing';routing:VpnRouting};
export interface LocalVpnApi {
  resetAccountAccess():boolean;
  acknowledgeAccountAccess():boolean;
  status():Promise<VpnLocalStatus>;
  enable():Promise<VpnLocalStatus>;
  disable():Promise<VpnLocalStatus>;
  snapshot():Promise<VpnSnapshot>;
  add(link:string):Promise<VpnSnapshot>;
  remove(id:string):Promise<VpnSnapshot>;
  check(id:string):Promise<VpnProfileCheck>;
  connection():Promise<VpnRuntimeStatus>;
  connect(id:string):Promise<VpnRuntimeStatus>;
  disconnect():Promise<VpnRuntimeStatus>;
  proxyAccess():Promise<VpnProxyAccess>;
  erase():Promise<VpnSnapshot>;
  routing(routing:VpnRouting):Promise<VpnSnapshot>;
}
export function decodeVpnRequest(input:unknown):VpnLocalRequest|null{
  if(exactObject(input,['op'])){
    if(input.op==='status'||input.op==='enable'||input.op==='disable'||input.op==='snapshot'||input.op==='erase'||input.op==='connection'||input.op==='disconnect'||input.op==='proxy-access')return {op:input.op};
  }
  if(exactObject(input,['op','link'])&&input.op==='add'&&typeof input.link==='string'&&input.link.length>0&&input.link.length<=8192)return {op:'add',link:input.link};
  if(exactObject(input,['op','id'])&&(input.op==='remove'||input.op==='check'||input.op==='connect')&&typeof input.id==='string'&&/^[a-f0-9]{32}$/.test(input.id))return {op:input.op,id:input.id};
  if(exactObject(input,['op','routing'])&&input.op==='routing'){
    const routing=validateRouting(input.routing);if(routing)return {op:'routing',routing};
  }
  return null;
}
