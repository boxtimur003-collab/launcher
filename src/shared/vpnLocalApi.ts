import {exactObject,validateRouting,type VpnProfileMeta,type VpnRouting} from './vpnPlan';
export type VpnSnapshot={profiles:VpnProfileMeta[];routing:VpnRouting};
export type VpnLocalStatus={available:boolean;enabled:boolean};
export type VpnLocalRequest=
  | {op:'status'|'enable'|'disable'|'snapshot'|'erase'}
  | {op:'add';link:string}
  | {op:'remove';id:string}
  | {op:'routing';routing:VpnRouting};
export interface LocalVpnApi {
  status():Promise<VpnLocalStatus>;
  enable():Promise<VpnLocalStatus>;
  disable():Promise<VpnLocalStatus>;
  snapshot():Promise<VpnSnapshot>;
  add(link:string):Promise<VpnSnapshot>;
  remove(id:string):Promise<VpnSnapshot>;
  erase():Promise<VpnSnapshot>;
  routing(routing:VpnRouting):Promise<VpnSnapshot>;
}
export function decodeVpnRequest(input:unknown):VpnLocalRequest|null{
  if(exactObject(input,['op'])){
    if(input.op==='status'||input.op==='enable'||input.op==='disable'||input.op==='snapshot'||input.op==='erase')return {op:input.op};
  }
  if(exactObject(input,['op','link'])&&input.op==='add'&&typeof input.link==='string'&&input.link.length>0&&input.link.length<=8192)return {op:'add',link:input.link};
  if(exactObject(input,['op','id'])&&input.op==='remove'&&typeof input.id==='string'&&/^[a-f0-9]{32}$/.test(input.id))return {op:'remove',id:input.id};
  if(exactObject(input,['op','routing'])&&input.op==='routing'){
    const routing=validateRouting(input.routing);if(routing)return {op:'routing',routing};
  }
  return null;
}
