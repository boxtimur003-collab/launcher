import type {PreviewProtocol} from './vpnPreview';

export type VpnMode = 'tun' | 'proxy';
export type RouteAction = 'direct' | 'vpn' | 'block';
export type DefaultRouteAction = Exclude<RouteAction,'block'>;
export type RouteRule = { kind: 'app' | 'domain'; value: string; action: RouteAction };
export type VpnRouting = { mode: VpnMode; defaultAction: DefaultRouteAction; rules: RouteRule[] };
export type VpnProfileMeta = { id: string; protocol: PreviewProtocol };
export type VpnPlan = { profile: VpnProfileMeta; routing: VpnRouting };
export const DEFAULT_ROUTING: VpnRouting = { mode: 'proxy', defaultAction: 'direct', rules: [] };
const protocols = new Set<unknown>(['VLESS','VMess','Trojan','Shadowsocks','Hysteria','Hysteria2','Подписка']);
export function exactObject(v:unknown,keys:readonly string[]):v is Record<string,unknown>{
  if(typeof v!=='object'||v===null||Array.isArray(v)) return false;
  const proto=Object.getPrototypeOf(v);
  return (proto===Object.prototype||proto===null)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
}
export function validProfileMeta(v:unknown):v is VpnProfileMeta{
  return exactObject(v,['id','protocol']) && typeof v.id==='string' && /^[a-f0-9]{32}$/.test(v.id) && protocols.has(v.protocol);
}
function action(v:unknown):v is RouteAction {return v==='direct'||v==='vpn'||v==='block';}
/** Explicit, ordered basename / DNS-domain rules, never executable paths, shell commands, or regex. */
export function validateRouting(value:unknown):VpnRouting|null{
  if(!exactObject(value,['mode','defaultAction','rules']) || (value.mode!=='tun'&&value.mode!=='proxy') || (value.defaultAction!=='direct'&&value.defaultAction!=='vpn') || !Array.isArray(value.rules) || value.rules.length>64)return null;
  const rules:RouteRule[]=[],seen=new Set<string>();
  for(const item of value.rules){
    if(!exactObject(item,['kind','value','action']) || (item.kind!=='app'&&item.kind!=='domain') || typeof item.value!=='string' || !action(item.action))return null;
    const name=item.value.toLowerCase();
    if(item.kind==='app'){
      if(!/^[a-z0-9][a-z0-9 ._-]{0,80}\.exe$/.test(name)||/\.\./.test(name)||/^(con|prn|aux|nul|com[1-9]|lpt[1-9])\.exe$/.test(name)||value.mode==='proxy')return null;
    }else{
      if(name.length>253||!(/\.[a-z]{2,63}$/.test(name)&&name.split('.').every(p=>/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(p))))return null;
    }
    const key=item.kind+':'+name;
    if(seen.has(key))return null;
    seen.add(key);rules.push({kind:item.kind,value:name,action:item.action});
  }
  return {mode:value.mode,defaultAction:value.defaultAction,rules};
}
export function validateVpnPlan(value:unknown):VpnPlan|null{
  if(!exactObject(value,['profile','routing'])||!validProfileMeta(value.profile)||value.profile.protocol==='Подписка') return null;
  const routing=validateRouting(value.routing);
  return routing?{profile:{...value.profile},routing}:null;
}
