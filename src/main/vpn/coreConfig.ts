import {jsonRecord,singleJsonProfile,isUnsupportedXhttpProfile,type JsonRecord} from '../../shared/vpnJsonProfile';
import {inspectVpnLink} from '../../shared/vpnPreview';
import {validateRouting,type VpnRouting,type RouteRule} from '../../shared/vpnPlan';

// Main-process data only. Do not send these objects to renderer, telemetry, logs or crash reports.
type Tls={enabled:true;server_name:string;insecure:false;utls?:{enabled:true;fingerprint:'chrome'};reality?:{enabled:true;public_key:string;short_id:string}};
type Server={tag:'profile';server:string;server_port:number;domain_resolver:'local'};
type Grpc={type:'grpc';service_name:string};
type Profile=
  | (Server & {type:'vless';uuid:string;flow?:'xtls-rprx-vision';tls:Tls;transport?:Grpc})
  | (Server & {type:'hysteria';auth_str:string;up_mbps:number;down_mbps:number;tls:Tls})
  | (Server & {type:'hysteria2';password:string;tls:Tls})
  | (Server & {type:'vmess';uuid:string;security:'auto'|'aes-128-gcm'|'chacha20-poly1305';alter_id:0;tls:Tls})
  | (Server & {type:'trojan';password:string;tls:Tls})
  | (Server & {type:'shadowsocks';method:'aes-128-gcm'|'aes-256-gcm'|'chacha20-ietf-poly1305';password:string});
type RuleSelector={domain_suffix:string[]}|{process_name:string[]};
type Rule=RuleSelector & ({action:'route';outbound:'direct'|'profile'}|{action:'reject'});
type OfflineConfig={
  log:{disabled:true};
  inbounds:[]; // Deliberately non-runnable as a local proxy/TUN. Native integration needs a separate review.
  dns:{servers:[{type:'local';tag:'local'}];final:'local'};
  outbounds:[{type:'direct';tag:'direct'},Profile];
  route:{rules:Rule[];final:'direct'|'profile';default_domain_resolver:'local'};
};
const fail=():never=>{throw new Error('Профиль или правила не поддерживаются проверенным ядром.');};
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const clean=(s:string):boolean=>s.length>0&&s.length<=4096&&!/[\s\\\u200b-\u200f\u202a-\u202e\u2060-\u206f]/u.test(s)&&!Array.from(s).some(c=>{const code=c.charCodeAt(0);return code<32||(code>=127&&code<=159);});
function text(v:unknown):string {return typeof v==='string'&&clean(v)?v:fail();}
function dns(v:unknown):string{
  const host=text(v).toLowerCase();
  if(host.length>253||!(/\.[a-z]{2,63}$/.test(host)&&host.split('.').every(p=>/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(p)))||/(?:^|\.)(?:localhost|local|internal|lan|home|test|invalid|onion|arpa)$/.test(host))fail();
  return host;
}
function port(v:unknown):number{
  if(typeof v!=='number'&&typeof v!=='string')return fail();
  const s=String(v);return /^[1-9]\d{0,4}$/.test(s)&&Number(s)<=65535?Number(s):fail();
}
const decode=(s:string):string=>text(decodeURIComponent(s));
function b64(raw:string):string{
  if(!/^[a-z0-9+/_-]+={0,2}$/i.test(raw))return fail();
  const normalized=raw.replace(/-/g,'+').replace(/_/g,'/').replace(/=+$/,'');
  if(normalized.length%4===1||(raw.includes('=')&&raw.length%4!==0))return fail();
  const data=Buffer.from(normalized,'base64');
  if(data.toString('base64').replace(/=+$/,'')!==normalized)return fail();
  return new TextDecoder('utf-8',{fatal:true}).decode(data);
}
function server(host:unknown,p:unknown):Server{return {tag:'profile',server:dns(host),server_port:port(p),domain_resolver:'local'};}
function tls(s:Server,sni?:string):Tls{return {enabled:true,server_name:sni?dns(sni):s.server,insecure:false};}
function query(tail:string,allowed:readonly string[]):Map<string,string>{
  // No raw options are forwarded. Duplicate, unknown, malformed or empty options fail closed.
  const before=tail.split('#',1)[0].replace(/^\//,'');
  if(!before)return new Map();
  if(!before.startsWith('?'))return fail();
  const params=new URLSearchParams(before.slice(1));const out=new Map<string,string>();
  for(const [k,v] of params){
    if(!allowed.includes(k)||out.has(k)||!clean(v))fail();
    out.set(k,v);
  }
  return out;
}
function tcp(p:Map<string,string>):void{
  if(p.has('type')&&!['tcp','raw'].includes(p.get('type')!))fail();
  if(p.has('headerType')&&p.get('headerType')!=='none')fail();
}
function vmessObject(json:string):Record<string,string|number>{
  // Restricted flat JSON object, not general config; detect duplicate keys before conversion.
  const output:Record<string,string|number>=Object.create(null) as Record<string,string|number>;
  let i=0;
  const skip=()=>{while(i<json.length&&/[ \t\r\n]/.test(json[i]))i++;};
  const take=(x:string)=>{skip();if(json[i++]!==x)fail();};
  const quoted=():string=>{skip();const token=/"(?:[^"\\]|\\.)*"/y;token.lastIndex=i;const m=token.exec(json);if(!m)return fail();i=token.lastIndex;return JSON.parse(m[0]) as string;};
  take('{');skip();
  if(json[i]!=='}')while(true){
    const key=quoted();if(Object.hasOwn(output,key))fail();take(':');skip();
    if(json[i]==='"')output[key]=quoted();
    else{const num=/(?:0|[1-9]\d*)/y;num.lastIndex=i;const m=num.exec(json);if(!m)return fail();output[key]=Number(m[0]);i=num.lastIndex;}
    skip();if(json[i]===','){i++;continue;}break;
  }
  take('}');skip();if(i!==json.length)fail();return output;
}
function vmess(raw:string):Profile{
  const v=vmessObject(b64(raw.slice(8)));
  const allowed=['v','ps','add','port','id','aid','scy','net','type','host','path','tls','sni','alpn','fp'];
  for(const name of allowed){if(Object.hasOwn(v,name)&&!['v','port','aid'].includes(name)&&typeof v[name]!=='string')return fail();}
  if(typeof v.ps==='string'&&v.ps.length>256)return fail();
  if(Object.keys(v).some(k=>!allowed.includes(k))||String(v.v)!=='2'||String(v.aid??0)!=='0'||v.net!=='tcp'||(v.type??'none')!=='none'||v.tls!=='tls'||Boolean(v.host)||Boolean(v.path)||Boolean(v.alpn)||Boolean(v.fp))return fail();
  const u=text(v.id),security=v.scy??'auto';
  if(!uuid.test(u)||(security!=='auto'&&security!=='aes-128-gcm'&&security!=='chacha20-poly1305'))return fail();
  const s=server(v.add,v.port);return {...s,type:'vmess',uuid:u,security,alter_id:0,tls:tls(s,v.sni?text(v.sni):undefined)};
}
const checkReality=(s:Server,sni:unknown,fp:unknown,key:unknown,sid:unknown):Tls=>{
 if(fp!=='chrome'||typeof key!=='string'||!(/^[a-zA-Z0-9_-]{43}$/.test(key)&&Buffer.from(key,'base64url').length===32&&Buffer.from(key,'base64url').toString('base64url')===key)||typeof sid!=='string'||!(/^(?:[a-f0-9]{2}){1,8}$/i.test(sid)))return fail();
 return {...tls(s,text(sni)),utls:{enabled:true,fingerprint:'chrome'},reality:{enabled:true,public_key:key,short_id:sid.toLowerCase()}};
};
function grpc(name:unknown):Grpc{if(typeof name!=='string'||!/^[A-Za-z0-9_.-]{1,128}$/.test(name))return fail();return {type:'grpc',service_name:name};}
function vlessProfile(s:Server,id:unknown,flow:unknown,tls:Tls,transport?:Grpc):Profile{
 if(typeof id!=='string'||!uuid.test(id)||(flow!==undefined&&flow!==''&&flow!=='xtls-rprx-vision')||(transport&&flow==='xtls-rprx-vision'))return fail();
 return {...s,type:'vless',uuid:id,...(flow==='xtls-rprx-vision'?{flow}:{}),tls,...(transport?{transport}:{})};
}
function bandwidth(v:unknown):number{if(typeof v!=='number'||!Number.isInteger(v)||v<1||v>10000)return fail();return v;}
/** Only a reviewed single outbound is extracted and regenerated, never forward an arbitrary core config. */
function jsonProfile(raw:string):Profile{
 const p=singleJsonProfile(raw);
 if(p.protocol==='vless'||p.protocol==='hysteria')return xrayProfile(p);
 const s=server(p.server,p.server_port);
 const t=jsonRecord(p.tls,['enabled','server_name','insecure'],['utls','reality']);
 if(t.enabled!==true||t.insecure!==false)return fail();
 let secure=tls(s,text(t.server_name));
 if(t.utls!==undefined||t.reality!==undefined){
  if(p.type!=='vless')return fail();const u=jsonRecord(t.utls,['enabled','fingerprint']),r=jsonRecord(t.reality,['enabled','public_key','short_id']);
  if(u.enabled!==true||r.enabled!==true)return fail();secure=checkReality(s,t.server_name,u.fingerprint,r.public_key,r.short_id);
 }
 if(p.type==='vless'){
  jsonRecord(p,['type','server','server_port','uuid','tls'],['flow','transport']);
  let transport:Grpc|undefined;if(p.transport!==undefined){const tr=jsonRecord(p.transport,['type','service_name']);if(tr.type!=='grpc')return fail();transport=grpc(tr.service_name);}
  return vlessProfile(s,p.uuid,p.flow,secure,transport);
 }
 if(p.type==='hysteria'){
  jsonRecord(p,['type','server','server_port','auth_str','up_mbps','down_mbps','tls']);return {...s,type:'hysteria',auth_str:text(p.auth_str),up_mbps:bandwidth(p.up_mbps),down_mbps:bandwidth(p.down_mbps),tls:secure};
 }
 if(p.type==='hysteria2'){
  jsonRecord(p,['type','server','server_port','password','tls']);return {...s,type:'hysteria2',password:text(p.password),tls:secure};
 }
 return fail();
}
function one(v:unknown):unknown{if(!Array.isArray(v)||v.length!==1)return fail();return v[0];}
function xrayProfile(p:JsonRecord):Profile{
 jsonRecord(p,['protocol','settings','streamSettings']);
 const stream=jsonRecord(p.streamSettings,['network','security'],['realitySettings','tlsSettings','grpcSettings','hysteriaSettings']);
 let s:Server,id:unknown,flow:unknown;
 if(p.protocol==='vless'){
  // Historical vnext or current flat Xray layout; both regenerate the same pinned sing-box outbound.
  const settings=p.settings;if(!settings||typeof settings!=='object')return fail();
  if(Object.hasOwn(settings,'vnext')){
   const legacy=jsonRecord(settings,['vnext']);const next=jsonRecord(one(legacy.vnext),['address','port','users']);const user=jsonRecord(one(next.users),['id','encryption'],['flow']);
   if(user.encryption!=='none')return fail();s=server(next.address,next.port);id=user.id;flow=user.flow;
  }else{
   const flat=jsonRecord(settings,['address','port','id','encryption'],['flow']);if(flat.encryption!=='none')return fail();s=server(flat.address,flat.port);id=flat.id;flow=flat.flow;
  }
 }else if(p.protocol==='hysteria'){
  const settings=jsonRecord(p.settings,['version','address','port']);if(settings.version!==2||stream.network!=='hysteria'||stream.security!=='tls')return fail();s=server(settings.address,settings.port);
 }else return fail();
 let secure:Tls;
 if(stream.security==='reality'&&p.protocol==='vless'&&stream.tlsSettings===undefined){
  const r=jsonRecord(stream.realitySettings,['serverName','fingerprint','shortId'],['publicKey','password']);
  if((r.publicKey===undefined)===(r.password===undefined))return fail();secure=checkReality(s,r.serverName,r.fingerprint,r.publicKey??r.password,r.shortId);
 }else if(stream.security==='tls'&&stream.realitySettings===undefined){
  const t=jsonRecord(stream.tlsSettings,['serverName'],['allowInsecure']);if(t.allowInsecure!==undefined&&t.allowInsecure!==false)return fail();secure=tls(s,text(t.serverName));
 }else return fail();
 if(p.protocol==='hysteria'){
  if(stream.grpcSettings!==undefined)return fail();const h=jsonRecord(stream.hysteriaSettings,['version','auth']);if(h.version!==2)return fail();
  return {...s,type:'hysteria2',password:text(h.auth),tls:secure};
 }
 if(stream.hysteriaSettings!==undefined)return fail();
 let transport:Grpc|undefined;
 if(stream.network==='grpc'){
  const g=jsonRecord(stream.grpcSettings,['serviceName'],['multiMode']);if(g.multiMode!==undefined&&g.multiMode!==false)return fail();transport=grpc(g.serviceName);
 }else if(!['tcp','raw'].includes(String(stream.network))||stream.grpcSettings!==undefined)return fail();
 return vlessProfile(s,id,flow,secure,transport);
}
function parse(raw:string):Profile{
  const inspected=inspectVpnLink(raw);
  if(!inspected.ok||inspected.protocol==='Подписка')return fail();
  if(raw.trimStart().startsWith('{'))return jsonProfile(raw);
  if(inspected.protocol==='VMess')return vmess(raw);
  const m=/^(vless|trojan|ss):\/\/([^@/?#]+)@([^:/?#@]+):([0-9]+)(\/?(?:\?[^#]*)?(?:#.*)?)$/.exec(raw);
  if(!m)return fail();
  const [,kind,user,host,portText,tail]=m,s=server(host,portText);
  if(kind==='ss'){
    if(tail.includes('?'))return fail();
    const decoded=decode(user),plain=decoded.includes(':')?decoded:b64(decoded),i=plain.indexOf(':');
    if(i<1)return fail();
    const method=plain.slice(0,i),password=text(plain.slice(i+1));
    if(method!=='aes-128-gcm'&&method!=='aes-256-gcm'&&method!=='chacha20-ietf-poly1305')return fail();
    return {...s,type:'shadowsocks',method,password};
  }
  if(kind==='trojan'){
    const p=query(tail,['security','sni','type','headerType']);tcp(p);
    if(p.has('security')&&p.get('security')!=='tls')return fail();
    return {...s,type:'trojan',password:decode(user),tls:tls(s,p.get('sni'))};
  }
  const p=query(tail,['security','encryption','sni','type','headerType','flow','fp','pbk','sid','serviceName','mode']);
  let transport:Grpc|undefined;if(p.get('type')==='grpc'){if(p.has('headerType')||(p.has('mode')&&p.get('mode')!=='gun'))return fail();transport=grpc(p.get('serviceName'));}else{tcp(p);if(p.has('serviceName')||p.has('mode'))return fail();}
  if(!uuid.test(user)||p.get('encryption')!=='none')return fail();
  const flow=p.get('flow');if(flow&&flow!=='xtls-rprx-vision')return fail();
  const t=tls(s,p.get('sni'));
  if(p.get('security')==='reality'){
    const key=p.get('pbk'),sid=p.get('sid');
    if(!p.has('sni')||p.get('fp')!=='chrome'||!key||!(/^[a-zA-Z0-9_-]{43}$/.test(key)&&Buffer.from(key,'base64url').length===32&&Buffer.from(key,'base64url').toString('base64url')===key)||!sid||!(/^(?:[a-f0-9]{2}){1,8}$/i.test(sid)))return fail();
    t.utls={enabled:true,fingerprint:'chrome'};t.reality={enabled:true,public_key:key,short_id:sid.toLowerCase()};
  }else if(p.get('security')!=='tls'||p.has('pbk')||p.has('sid')||p.has('fp'))return fail();
  return vlessProfile(s,user,flow,t,transport);
}
function rule(item:RouteRule):Rule{
  const target:RuleSelector=item.kind==='app'?{process_name:[item.value]}:{domain_suffix:[item.value]};
  return item.action==='block'?{...target,action:'reject'}:{...target,action:'route',outbound:item.action==='direct'?'direct':'profile'};
}
export function generateOfflineCoreConfig(link:unknown,routes:unknown):string{
  if(typeof link==='string'&&link.length<=8192&&isUnsupportedXhttpProfile(link))throw Error('XHTTP не поддерживается ядром sing-box 1.14.11.');
  try {
    if(typeof link!=='string')return fail();
    const routing:VpnRouting|null=validateRouting(routes);
    if(!routing)return fail();
    const profile=parse(link);
    const config:OfflineConfig={
      log:{disabled:true},inbounds:[],dns:{servers:[{type:'local',tag:'local'}],final:'local'},
      outbounds:[{type:'direct',tag:'direct'},profile],
      route:{rules:routing.rules.map(rule),final:routing.defaultAction==='direct'?'direct':'profile',default_domain_resolver:'local'}
    };
    const output=JSON.stringify(config);
    if(output.length>32768)return fail();
    return output;
  }catch{return fail();}
}
