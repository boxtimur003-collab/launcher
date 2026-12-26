import {createHash} from 'node:crypto';
import path from 'node:path';
import {exactObject,validProfileMeta,validateRouting,type VpnRouting,type VpnProfileMeta} from '../../shared/vpnPlan';
import {inspectVpnLink} from '../../shared/vpnPreview';
import {generateOfflineCoreConfig} from './coreConfig';
import {CORE_VERSION} from './coreProvenance';

// Standalone schema planner ONLY. No consumer, executable configuration, kernel route, DNS, driver or network action.
export const TUN_CONFIG_DRAFT_ENABLED=false;
const MAX_TARGETS=32, MAX_PROOF_MS=120_000;
const fail=():never=>{throw new Error('Селективный TUN: план недоступен или не проверен.');};
const id=(v:unknown):v is string=>typeof v==='string'&&/^[a-f0-9]{32}$/.test(v);
const digest=(v:unknown):v is string=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const number=(v:unknown,min:number,max:number):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=min&&v<=max;
const hash=(v:unknown)=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
function ipv4(value:unknown):number[]|null{
 if(typeof value!=='string'||value.length>15)return null;const p=value.split('.');if(p.length!==4||p.some(x=>!/^(?:0|[1-9][0-9]{0,2})$/.test(x)||Number(x)>255))return null;return p.map(Number);
}
function ordinaryHost(value:unknown,allowPrivate=false):value is string{
 const p=ipv4(value);if(!p)return false;const [a,b,c]=p;
 if(a===0||a===127||a>=224||a===169&&b===254||a===192&&(b===0||b===88&&c===99)||a===198&&(b===18||b===19||b===51&&c===100)||a===203&&b===0&&c===113)return false;
 return allowPrivate||!(a===10||a===100&&b>=64&&b<=127||a===172&&b>=16&&b<=31||a===192&&b===168);
}
function targetCidr(value:unknown):value is string{return typeof value==='string'&&value.endsWith('/32')&&ordinaryHost(value.slice(0,-3));}
function tunnelAddress(value:unknown):value is string{
 if(typeof value!=='string'||!value.endsWith('/30'))return false;const p=ipv4(value.slice(0,-3));if(!p)return false;
 const [a,b,,d]=p;return d%4===1&&(a===10||a===172&&b>=16&&b<=31||a===192&&b===168);
}
function processPath(value:unknown,basename:string):value is string{
 // A match selector, NEVER executed. Native verifier must attest canonical resolved file identity.
 if(typeof value!=='string'||value.length>260||!(/^[A-Za-z]:\\(?:[A-Za-z0-9 _().-]+\\)*[A-Za-z0-9 _().-]+\.exe$/i).test(value)||value.split('\\').some(part=>part==='.'||part==='..'||part.endsWith('.')||part.endsWith(' ')))return false;
 return path.win32.normalize(value)===value&&path.win32.basename(value).toLowerCase()===basename;
}
const nic=(v:unknown):v is string=>typeof v==='string'&&/^[\p{L}\p{N} _.-]{1,80}$/u.test(v)&&v.trim()===v&&!v.startsWith('.')&&!v.endsWith('.');
export type TunDraftTarget={ruleIndex:number;destination:string;ports:number[];processPath:string|null;selectionProofId:string};
export type TunDraftPlan={version:1;engineVersion:typeof CORE_VERSION;sessionId:string;profileId:string;profileRevision:string;routing:VpnRouting;
 interface:{name:string;address:string};upstream:{serverIp:string;egressInterface:string;sourceIp:string;endpointProofId:string};targets:TunDraftTarget[];scopeProofId:string};
export type TunDraftConsent={sessionId:string;planDigest:string;issuedAt:number;expiresAt:number;proofId:string};
export type TunStoredProfile={profile:VpnProfileMeta;revision:string;link:string;routing:VpnRouting};
/** All proof callbacks are future trusted-main/native contracts, not renderer assertions.
 * No default implementation. No actual lookup, DNS resolution, route inspection or profile access here. */
export interface TunDraftVerifier{
 verifyConsent(consent:TunDraftConsent,plan:TunDraftPlan,now:number):boolean;
 verifyCurrentStoredProfile(plan:TunDraftPlan,stored:TunStoredProfile):boolean;
 verifyUpstream(plan:TunDraftPlan,serverName:string,port:number):boolean;
 verifyTarget(plan:TunDraftPlan,target:TunDraftTarget):boolean;
 // Must prove a current selective, non-overlapping interception/egress plan and absence of direct fallback
 // for the approved traffic, including DNS/IPv6/new destinations. Not implemented by static /32 routes alone.
 verifyScope(plan:TunDraftPlan):boolean;
}
function normalizePlan(raw:unknown):TunDraftPlan{
 if(!exactObject(raw,['version','engineVersion','sessionId','profileId','profileRevision','routing','interface','upstream','targets','scopeProofId'])||raw.version!==1||raw.engineVersion!==CORE_VERSION||!id(raw.sessionId)||!id(raw.profileId)||!id(raw.profileRevision)||!id(raw.scopeProofId))return fail();
 const routing=validateRouting(raw.routing);
 // Outside this LIMITED scope remains ordinary OS traffic. A direct rule inside captured traffic or whole-device default is not supported.
 if(!routing||routing.mode!=='tun'||routing.defaultAction!=='direct'||routing.rules.length<1||routing.rules.some(r=>r.action==='direct')||!routing.rules.some(r=>r.action==='vpn'))return fail();
 if(!exactObject(raw.interface,['name','address'])||typeof raw.interface.name!=='string'||!/^TimorTun-[a-f0-9]{8}$/.test(raw.interface.name)||!tunnelAddress(raw.interface.address))return fail();
 if(!exactObject(raw.upstream,['serverIp','egressInterface','sourceIp','endpointProofId'])||!ordinaryHost(raw.upstream.serverIp)||!ordinaryHost(raw.upstream.sourceIp,true)||!nic(raw.upstream.egressInterface)||raw.upstream.egressInterface.toLowerCase()===raw.interface.name.toLowerCase()||!id(raw.upstream.endpointProofId))return fail();
 const tunnel=ipv4(raw.interface.address.slice(0,-3))!,source=ipv4(raw.upstream.sourceIp)!;
 if(raw.upstream.serverIp===raw.upstream.sourceIp||(tunnel.slice(0,3).every((v,i)=>v===source[i])&&Math.floor(tunnel[3]/4)===Math.floor(source[3]/4)))return fail();
 if(!Array.isArray(raw.targets)||raw.targets.length<1||raw.targets.length>MAX_TARGETS)return fail();
 const targets:TunDraftTarget[]=[],seen=new Set<string>(),covered=new Set<number>();
 for(const item of raw.targets){
  if(!exactObject(item,['ruleIndex','destination','ports','processPath','selectionProofId'])||!number(item.ruleIndex,0,routing.rules.length-1)||!targetCidr(item.destination)||!id(item.selectionProofId)||!Array.isArray(item.ports)||item.ports.length<1||item.ports.length>8||seen.has(item.destination))return fail();
  const rule=routing.rules[item.ruleIndex],ports:number[]=[];
  for(const port of item.ports){if(!number(port,1,65535)||port===53||port===853||ports.includes(port))return fail();ports.push(port);}
  if(rule.kind==='domain'){if(item.processPath!==null||ports.some(p=>p!==80&&p!==443)||/(?:^|\.)(?:localhost|local|internal|lan|home|test|invalid|onion|arpa)$/.test(rule.value))return fail();}
  else if(!processPath(item.processPath,rule.value))return fail(); // never accept unverified basename-only matching
  if(item.destination===raw.upstream.serverIp+'/32'||item.destination===raw.upstream.sourceIp+'/32')return fail(); // no recursion or local interception
  seen.add(item.destination);covered.add(item.ruleIndex);targets.push({ruleIndex:item.ruleIndex,destination:item.destination,ports:[...ports].sort((a,b)=>a-b),processPath:item.processPath as string|null,selectionProofId:item.selectionProofId});
 }
 if(covered.size!==routing.rules.length)return fail(); // never silently omit or broaden a saved rule
 targets.sort((a,b)=>a.ruleIndex-b.ruleIndex||(a.destination<b.destination?-1:a.destination>b.destination?1:0));
 return {version:1,engineVersion:CORE_VERSION,sessionId:raw.sessionId,profileId:raw.profileId,profileRevision:raw.profileRevision,routing,
  interface:{name:raw.interface.name,address:raw.interface.address},upstream:{serverIp:raw.upstream.serverIp,egressInterface:raw.upstream.egressInterface,sourceIp:raw.upstream.sourceIp,endpointProofId:raw.upstream.endpointProofId},targets,scopeProofId:raw.scopeProofId};
}
export function tunDraftPlanDigest(raw:unknown):string{return hash(normalizePlan(raw));}
function consent(raw:unknown,plan:TunDraftPlan,now:number,proof:TunDraftVerifier):void{
 if(!exactObject(raw,['sessionId','planDigest','issuedAt','expiresAt','proofId'])||raw.sessionId!==plan.sessionId||!digest(raw.planDigest)||raw.planDigest!==hash(plan)||!number(raw.issuedAt,0,Number.MAX_SAFE_INTEGER)||!number(raw.expiresAt,0,Number.MAX_SAFE_INTEGER)||!number(now,0,Number.MAX_SAFE_INTEGER)||raw.issuedAt>now||raw.expiresAt<=now||raw.expiresAt-raw.issuedAt>MAX_PROOF_MS||!id(raw.proofId))return fail();
 const accepted:TunDraftConsent={sessionId:plan.sessionId,planDigest:hash(plan),issuedAt:raw.issuedAt,expiresAt:raw.expiresAt,proofId:raw.proofId};
 if(proof.verifyConsent(accepted,plan,now)!==true)return fail();
}
type Match={inbound:string[];ip_version?:4;network?:string[];ip_cidr?:string[];port?:number[];domain?:string[];domain_suffix?:string[];process_path?:string[];protocol?:string[]};
type RuleDraft={action:'reject'}|({action:'sniff';sniffer:['http','tls'];timeout:'300ms'}&Match)|{type:'logical';mode:'and';rules:Match[];action:'reject'}|{type:'logical';mode:'and';rules:Match[];action:'route';outbound:'profile';override_address:string};
/** Intentionally NOT a sing-box executable JSON object. No raw URI/secret returned to renderer/logs.
 * The main-only outbound draft contains the vetted upstream credential; never persist/serialize for UI. */
export type TunConfigDraft={status:'disabled-schema-draft';engineVersion:typeof CORE_VERSION;planDigest:string;
 proposedInbound:{type:'tun';tag:'timor-selective';interface_name:string;address:[string];mtu:1280;dns_mode:'disabled';auto_route:false;strict_route:false;auto_redirect:false;stack:'system'};
 // Explicit separate components prevent accidental core invocation. No assembled config or engine adapter.
 proposedRoute:{rules:RuleDraft[];final:'profile';auto_detect_interface:false};
 proposedOutbound:Record<string,unknown>;capturedDestinations:string[];nativeProofRequired:true};
export function createDisabledTunConfigDraft(raw:unknown,stored:unknown,consentRaw:unknown,now:number,proof:TunDraftVerifier):TunConfigDraft{
 const plan=normalizePlan(raw);consent(consentRaw,plan,now,proof);
 if(!exactObject(stored,['profile','revision','link','routing'])||!validProfileMeta(stored.profile)||stored.profile.id!==plan.profileId||stored.revision!==plan.profileRevision||typeof stored.link!=='string')return fail();
 const routing=validateRouting(stored.routing);if(!routing||JSON.stringify(routing)!==JSON.stringify(plan.routing))return fail();
 const inspected=inspectVpnLink(stored.link);if(!inspected.ok||inspected.protocol!==stored.profile.protocol||inspected.protocol==='Подписка')return fail();
 const current:TunStoredProfile={profile:{...stored.profile},revision:plan.profileRevision,link:stored.link,routing};
 if(proof.verifyCurrentStoredProfile(plan,current)!==true||proof.verifyScope(plan)!==true||plan.targets.some(t=>proof.verifyTarget(plan,t)!==true))return fail();
 // Reuse the vetted, exact-version strict profile generator, not raw caller JSON or arbitrary options.
 const base=JSON.parse(generateOfflineCoreConfig(current.link,plan.routing)) as {outbounds:Record<string,unknown>[]};
 const upstream=base.outbounds[1];if(!upstream||upstream.tag!=='profile'||typeof upstream.server!=='string'||!number(upstream.server_port,1,65535)||proof.verifyUpstream(plan,upstream.server,upstream.server_port)!==true)return fail();
 const proposedOutbound={...upstream,server:plan.upstream.serverIp,bind_interface:plan.upstream.egressInterface,inet4_bind_address:plan.upstream.sourceIp,connect_timeout:'5s'};
 // Server endpoint is a separately attested literal. Keep protocol TLS validation/SNI from the vetted profile.
 // Do not install DNS or rely on resolver fallback for this proposal. Pin every allowed destination below.
 delete (proposedOutbound as Record<string,unknown>).domain_resolver;
 const rules:RuleDraft[]=[];
 for(const target of plan.targets){const rule=plan.routing.rules[target.ruleIndex];
  const scoped:Match={inbound:['timor-selective'],ip_version:4,network:['tcp'],ip_cidr:[target.destination],port:target.ports};
  if(rule.kind==='domain')rules.push({...scoped,action:'sniff',sniffer:['http','tls'],timeout:'300ms'});
  // sing-box default rule groups domain and IP selectors with OR; use independent logical AND children.
  const selector:Match=rule.kind==='domain'?{inbound:['timor-selective'],domain:[rule.value],domain_suffix:['.'+rule.value],protocol:['http','tls']}:{inbound:['timor-selective'],process_path:[target.processPath!]};
  if(rule.action==='block')rules.push({type:'logical',mode:'and',rules:[scoped,selector],action:'reject'});
  else rules.push({type:'logical',mode:'and',rules:[scoped,selector],action:'route',outbound:'profile',override_address:target.destination.slice(0,-3)});
 }
 rules.push({action:'reject'}); // all unmatched/unknown metadata/other port/family/transport rejected inside core, no direct outbound
 return {status:'disabled-schema-draft',engineVersion:CORE_VERSION,planDigest:hash(plan),
  proposedInbound:{type:'tun',tag:'timor-selective',interface_name:plan.interface.name,address:[plan.interface.address],mtu:1280,dns_mode:'disabled',auto_route:false,strict_route:false,auto_redirect:false,stack:'system'},
  proposedRoute:{rules,final:'profile',auto_detect_interface:false},proposedOutbound,capturedDestinations:plan.targets.map(t=>t.destination),nativeProofRequired:true};
}
