import {inspectVpnLink,type PreviewProtocol} from '../../shared/vpnPreview';
import {isUnsupportedXhttpProfile} from '../../shared/vpnJsonProfile';
import {DEFAULT_ROUTING} from '../../shared/vpnPlan';
import {generateOfflineCoreConfig} from './coreConfig';
import {classifyXrayXhttpDraft} from './xrayXhttpDraft';

/** Main-only redacted offline classification, not a provider selector or entitlement.
 * Engine admission is explicitly separate and remains unavailable. No fallback,
 * no direct connection, no URI, endpoint, credentials, config or command escapes. */
export const VPN_PROVIDER_DISPATCH_ENABLED=false as const;
export type VpnProfileBackendDraft=
 | {ok:true;backend:'sing-box';protocol:PreviewProtocol;transport:'tcp'|'grpc'|'hysteria'|'hysteria2';status:'offline-only-disabled'}
 | {ok:true;backend:'xray';protocol:'VLESS';transport:'xhttp';security:'reality'|'tls';status:'offline-only-disabled'}
 | {ok:true;backend:null;protocol:'Подписка';transport:null;status:'subscription-unavailable'}
 | {ok:false};
export function classifyVpnProfileBackendDraft(raw:unknown):VpnProfileBackendDraft{
 if(typeof raw!=='string'||raw.length===0||raw.length>8192)return {ok:false};
 // This branch is terminal even when Xray strict parsing refuses the input.
 // Do not try another engine or downgrade the transport.
 if(isUnsupportedXhttpProfile(raw)){
  const classified=classifyXrayXhttpDraft(raw);
  return classified.ok?{ok:true,backend:'xray',protocol:'VLESS',transport:'xhttp',security:classified.security,status:'offline-only-disabled'}:{ok:false};
 }
 const preview=inspectVpnLink(raw);if(!preview.ok)return {ok:false};
 if(preview.protocol==='Подписка')return {ok:true,backend:null,protocol:'Подписка',transport:null,status:'subscription-unavailable'};
 try{
  const config=JSON.parse(generateOfflineCoreConfig(raw,DEFAULT_ROUTING)) as {outbounds:readonly [{type:'direct'},{type:string;transport?:{type:string}}]};
  const profile=config.outbounds[1],transport=profile.type==='hysteria'?'hysteria':profile.type==='hysteria2'?'hysteria2':profile.transport?.type==='grpc'?'grpc':'tcp';
  return {ok:true,backend:'sing-box',protocol:preview.protocol,transport,status:'offline-only-disabled'};
 }catch{return {ok:false};}
}
