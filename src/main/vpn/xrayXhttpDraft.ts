import {isUnsupportedXhttpProfile,jsonRecord,singleJsonProfile} from '../../shared/vpnJsonProfile';

/** Source-only, MAIN process draft. Never import into a renderer/preload,
 * execute a child, attach a listener, or send this object to logs/telemetry.
 * No runtime/admission implementation is supplied by this module. */
export const XRAY_XHTTP_DRAFT_GATE = Object.freeze({
  backend: 'xray',
  version: '26.12.22',
  enabled: false,
  approvedBinarySha256: null,
  trustedAccountLeaseAvailable: false,
} as const);
type Mode = 'auto'|'packet-up'|'stream-up'|'stream-one';
type XhttpSettings = Readonly<{host?:string;path:string;mode:Mode}>;
type Alpn = 'h2'|'http/1.1';
type TlsSettings = Readonly<{
  serverName:string;allowInsecure:false;fingerprint?:'chrome';alpn?:readonly Alpn[];
}>;
type RealitySettings = Readonly<{
  serverName:string;fingerprint:'chrome';password:string;shortId:string;spiderX?:string;
}>;
/** A single outbound fragment, not a core config. No inbounds, DNS, routes,
 * direct fallback or process arguments. Fields may contain account secrets. */
export type XrayXhttpOutboundDraft=Readonly<{
  protocol:'vless';
  // v26.12.22 removed legacy settings.vnext; emit only its flat settings.
  settings:Readonly<{address:string;port:number;id:string;encryption:'none'}>;
  streamSettings:
    | Readonly<{network:'xhttp';security:'reality';xhttpSettings:XhttpSettings;realitySettings:RealitySettings}>
    | Readonly<{network:'xhttp';security:'tls';xhttpSettings:XhttpSettings;tlsSettings:TlsSettings}>;
}>;
export type XrayXhttpDraft=Readonly<{
  backend:'xray';status:'offline-only-disabled';outbound:XrayXhttpOutboundDraft;
}>;
export type XhttpDraftClassification =
  | {ok:true;backend:'xray';transport:'xhttp';security:'reality'|'tls';status:'offline-only-disabled'}
  | {ok:false};
const fail=():never=>{throw Error('Неподдерживаемый XHTTP профиль. Подключение недоступно.');};
const modes=new Set<unknown>(['auto','packet-up','stream-up','stream-one']);
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const clean=(s:string):boolean=>s.length>0&&s.length<=4096&&
  !/[\s\\\u200b-\u200f\u202a-\u202e\u2060-\u206f]/u.test(s)&&
  !Array.from(s).some(c=>{const code=c.charCodeAt(0);return code<32||(code>=127&&code<=159);});
function text(v:unknown):string {return typeof v==='string'&&clean(v)?v:fail();}
function dns(v:unknown):string{
  const host=text(v),lower=host.toLowerCase();
  // Same conservative DNS shape as the reviewed sing-box parser, but do not
  // substitute host/SNI or normalize the supplied spelling. DNS publicness
  // cannot be established offline.
  if(host.length>253||!(/\.[a-z]{2,63}$/.test(lower)&&lower.split('.').every(p=>/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(p)))||
    /(?:^|\.)(?:localhost|local|internal|lan|home|test|invalid|onion|arpa)$/.test(lower))return fail();
  return host;
}
function port(v:unknown):number{
  if(typeof v!=='number'&&typeof v!=='string')return fail();
  const s=String(v);return /^[1-9]\d{0,4}$/.test(s)&&Number(s)<=65535?Number(s):fail();
}
function path(v:unknown):string{
  const s=text(v);
  // Narrow, lossless subset. No second decode or path normalizer, no query,
  // dot segments, authority/path ambiguity, or implicit path substitution.
  return s.length<=512&&/^\/[A-Za-z0-9._~/-]*$/.test(s)&&!s.includes('//')&&
    !s.split('/').some(part=>part==='.'||part==='..')?s:fail();
}
function key(v:unknown):string{
  if(typeof v!=='string'||!/^[a-zA-Z0-9_-]{43}$/.test(v))return fail();
  const material=Buffer.from(v,'base64url');
  return material.length===32&&material.toString('base64url')===v&&material.some(x=>x!==0)?v:fail();
}
function shortId(v:unknown):string{
  // Empty shortId is supported by some upstream servers but deliberately
  // outside this first adapter's verified subset. No padding or replacement.
  return typeof v==='string'&&/^(?:[a-f0-9]{2}){1,8}$/i.test(v)?v:fail();
}
function mode(v:unknown):Mode{return modes.has(v)?v as Mode:fail();}
function one(v:unknown):unknown{return Array.isArray(v)&&v.length===1?v[0]:fail();}
type CommonParts={address:unknown;port:unknown;id:unknown;encryption:unknown;flow?:unknown;
  serverName:unknown;host?:unknown;path:unknown;mode:unknown};
type Parts=CommonParts & (
  | {security:'reality';fingerprint:unknown;password:unknown;shortId:unknown;spiderX?:unknown}
  | {security:'tls';fingerprint?:unknown;alpn?:unknown;allowInsecure?:unknown}
);
function alpn(v:unknown):readonly Alpn[]{
  if(!Array.isArray(v)||v.length<1||v.length>2)return fail();
  const values:Alpn[]=[];
  for(const entry of v){if((entry!=='h2'&&entry!=='http/1.1')||values.includes(entry))return fail();values.push(entry);}
  return Object.freeze(values);
}
function build(p:Parts):XrayXhttpDraft{
  if(typeof p.id!=='string'||!uuid.test(p.id)||p.encryption!=='none'||
      (p.flow!==undefined&&p.flow!==''))return fail();
  const address=dns(p.address),serverName=dns(p.serverName);
  const xhttpSettings:XhttpSettings=Object.freeze({
    ...(p.host===undefined?{}:{host:p.host===''?'':dns(p.host)}),
    path:path(p.path),mode:mode(p.mode),
  });
  const settings=Object.freeze({address,port:port(p.port),id:p.id,encryption:'none'} as const);
  let streamSettings:XrayXhttpOutboundDraft['streamSettings'];
  if(p.security==='reality'){
    if(p.fingerprint!=='chrome')return fail();
    const realitySettings:RealitySettings=Object.freeze({
      serverName,fingerprint:'chrome',password:key(p.password),shortId:shortId(p.shortId),
      ...(p.spiderX===undefined?{}:{spiderX:path(p.spiderX)}),
    });
    streamSettings=Object.freeze({network:'xhttp',security:'reality',xhttpSettings,realitySettings});
  }else{
    // Standard CA+hostname certificate validation only; no custom trust or
    // optional downgrade. Omitted fingerprint/ALPN retain native defaults.
    if((p.allowInsecure!==undefined&&p.allowInsecure!==false)||
        (p.fingerprint!==undefined&&p.fingerprint!=='chrome'))return fail();
    const tlsSettings:TlsSettings=Object.freeze({
      serverName,allowInsecure:false,
      ...(p.fingerprint===undefined?{}:{fingerprint:'chrome' as const}),
      ...(p.alpn===undefined?{}:{alpn:alpn(p.alpn)}),
    });
    streamSettings=Object.freeze({network:'xhttp',security:'tls',xhttpSettings,tlsSettings});
  }
  return Object.freeze({backend:'xray',status:'offline-only-disabled',outbound:Object.freeze({
    protocol:'vless',settings,streamSettings,
  })});
}
function fromJson(raw:string):XrayXhttpDraft{
  const p=jsonRecord(singleJsonProfile(raw),['protocol','settings','streamSettings']);
  if(p.protocol!=='vless')return fail();
  // Read strictly either historical single-user JSON input or the current
  // flat JSON input; never forward a mixed or nested object to the core.
  let address:unknown,portValue:unknown,id:unknown,encryption:unknown,flow:unknown;
  if(p.settings&&typeof p.settings==='object'&&Object.hasOwn(p.settings,'vnext')){
    const settings=jsonRecord(p.settings,['vnext']);
    const next=jsonRecord(one(settings.vnext),['address','port','users']);
    const user=jsonRecord(one(next.users),['id','encryption'],['flow']);
    ({address,port:portValue}=next);({id,encryption,flow}=user);
  }else{
    const settings=jsonRecord(p.settings,['address','port','id','encryption'],['flow']);
    ({address,port:portValue,id,encryption,flow}=settings);
  }
  if(typeof portValue!=='number')return fail();
  const stream=jsonRecord(p.streamSettings,['network','security'],['xhttpSettings','splithttpSettings','realitySettings','tlsSettings']);
  if((stream.network!=='xhttp'&&stream.network!=='splithttp')||
      (stream.xhttpSettings===undefined)===(stream.splithttpSettings===undefined))return fail();
  const x=jsonRecord(stream.xhttpSettings??stream.splithttpSettings,['path','mode'],['host']);
  const common={address,port:portValue,id,encryption,flow,host:x.host,path:x.path,mode:x.mode};
  if(stream.security==='reality'&&stream.tlsSettings===undefined){
    const r=jsonRecord(stream.realitySettings,['serverName','fingerprint','shortId'],['password','publicKey','spiderX']);
    if((r.password===undefined)===(r.publicKey===undefined))return fail();
    return build({...common,security:'reality',serverName:r.serverName,fingerprint:r.fingerprint,
      password:r.password??r.publicKey,shortId:r.shortId,spiderX:r.spiderX});
  }
  if(stream.security==='tls'&&stream.realitySettings===undefined){
    const t=jsonRecord(stream.tlsSettings,['serverName'],['allowInsecure','fingerprint','alpn']);
    return build({...common,security:'tls',serverName:t.serverName,fingerprint:t.fingerprint,
      allowInsecure:t.allowInsecure,alpn:t.alpn});
  }
  return fail();
}
function fromUri(raw:string):XrayXhttpDraft{
  if(!clean(raw)||/%(?![\da-f]{2})/i.test(raw))return fail();
  const m=/^vless:\/\/([^@/?#]+)@([^:/?#@]+):([0-9]+)\/?\?([^#]+)(?:#([^#]*))?$/.exec(raw);
  if(!m)return fail();
  // Human labels are not forwarded, but reject malformed or ambiguous values.
  if(m[5]!==undefined&&m[5]!==''){const label=decodeURIComponent(m[5]);if(label.length>256||Array.from(label).some(c=>{const n=c.charCodeAt(0);return n<32||n>=127&&n<=159||n>=0x202a&&n<=0x202e||n>=0x2066&&n<=0x2069;}))return fail();}
  const allowed=new Set(['type','security','encryption','flow','sni','fp','pbk','sid','spx','host','path','mode','alpn']);
  const q=new Map<string,string>();
  for(const segment of m[4].split('&')){
    const match=/^([A-Za-z]+)=([^=]*)$/.exec(segment);
    if(!match||!allowed.has(match[1])||q.has(match[1])||match[2].includes('+'))return fail();
    const value=decodeURIComponent(match[2]);if(value!==''&&!clean(value))return fail();q.set(match[1],value);
  }
  if(q.get('type')!=='xhttp'&&q.get('type')!=='splithttp')return fail();
  const common={address:m[2],port:m[3],id:m[1],encryption:q.get('encryption'),flow:q.get('flow'),
    serverName:q.get('sni'),host:q.get('host'),path:q.get('path'),mode:q.get('mode')};
  if(q.get('security')==='reality'&&!q.has('alpn')){
    return build({...common,security:'reality',fingerprint:q.get('fp'),password:q.get('pbk'),
      shortId:q.get('sid'),spiderX:q.get('spx')});
  }
  if(q.get('security')==='tls'&&!q.has('pbk')&&!q.has('sid')&&!q.has('spx')){
    return build({...common,security:'tls',fingerprint:q.get('fp'),
      alpn:q.has('alpn')?q.get('alpn')!.split(','):undefined});
  }
  return fail();
}
export function generateXrayXhttpOutboundDraft(raw:unknown):XrayXhttpDraft{
  try {
    if(typeof raw!=='string'||raw.length===0||raw.length>8192||!isUnsupportedXhttpProfile(raw))return fail();
    return raw.trimStart().startsWith('{')?fromJson(raw):fromUri(raw);
  }catch{return fail();} // Never echo raw profile fields/errors.
}
/** Classification bridge proposal only, redacted. Existing sing-box adapter
 * still refuses XHTTP; this does not change it or select a runtime. */
export function classifyXrayXhttpDraft(raw:unknown):XhttpDraftClassification{
  try{const result=generateXrayXhttpOutboundDraft(raw);return {ok:true,backend:'xray',transport:'xhttp',security:result.outbound.streamSettings.security,status:'offline-only-disabled'};}
  catch{return {ok:false};}
}
