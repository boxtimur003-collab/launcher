/** Disposable runner-only TUN lab policy. Pure data; no route, DNS, interface or process operations. */
export const TEST_PREFIX='198.18.0.0/30';
export const TEST_ADDRESS='198.18.0.1';
export const TEST_DESTINATION='198.18.0.2';
export const TEST_ADAPTER=/^TimorVpnQa-[a-f0-9]{8}$/;
type Family='IPv4'|'IPv6';
type Store='ActiveStore'|'PersistentStore';
export type Adapter={index:number;guid:string;name:string};
export type Address={index:number;family:Family;address:string;prefixLength:number;store:Store};
export type Route={index:number;family:Family;prefix:string;nextHop:string;metric:number;store:Store};
export type Dns={index:number;family:Family;servers:string[]};
export type Snapshot={adapters:Adapter[];addresses:Address[];routes:Route[];dns:Dns[];proxyDigest:string;winHttpDigest:string};
export type Ownership=Adapter & {createdAddress:typeof TEST_ADDRESS};
export type Cleanup={route:Route[];address:Address[]};
const qaRoutes=new Set([TEST_PREFIX,TEST_ADDRESS+'/32','198.18.0.3/32']);
const failure=():never=>{throw new Error('TUN QA baseline/ownership cannot be proven; stop and discard runner.');};
function ip4(raw:string):number{
  if(!/^(?:0|[1-9]\d{0,2})(?:\.(?:0|[1-9]\d{0,2})){3}$/.test(raw))return failure();
  const parts=raw.split('.').map(Number);if(parts.some(n=>n>255))return failure();
  return parts.reduce((n,p)=>n*256+p,0);
}
function range(prefix:string):[number,number]{
  const match=/^([^/]+)\/(0|[1-9]|[12]\d|3[0-2])$/.exec(prefix);if(!match)return failure();
  const start=ip4(match[1]),size=2**(32-Number(match[2])),base=Math.floor(start/size)*size;
  return [base,base+size-1];
}
function overlaps(prefix:string):boolean{
  const [a,b]=range(prefix),[x,y]=range(TEST_PREFIX);return a<=y&&x<=b;
}
// OS snapshot collector normalizes keys upfront; compare as multisets without logging any values.
function canonical<T>(values:readonly T[]):string[]{return values.map(value=>JSON.stringify(value,Object.keys(value as object).sort())).sort();}
function same<T>(a:readonly T[],b:readonly T[]):boolean{return JSON.stringify(canonical(a))===JSON.stringify(canonical(b));}
function stateSame(before:Snapshot,after:Snapshot):boolean{return before.proxyDigest===after.proxyDigest&&before.winHttpDigest===after.winHttpDigest&&same(before.adapters,after.adapters)&&same(before.addresses,after.addresses)&&same(before.routes,after.routes)&&same(before.dns,after.dns);}
function validName(name:string):void {if(!TEST_ADAPTER.test(name))failure();}
function baseline(before:Snapshot,name:string):void{
  validName(name);
  if(before.adapters.some(a=>a.name.toLowerCase()===name.toLowerCase()))failure();
  if(before.routes.some(r=>r.family==='IPv4'&&r.prefix!=='0.0.0.0/0'&&overlaps(r.prefix)))failure();
  if(before.addresses.some(a=>a.family==='IPv4'&&overlaps(a.address+'/'+a.prefixLength)))failure();
}
export function preflightTun(before:Snapshot,name:string):void{baseline(before,name);}
export function buildTunQaConfig(name:string,port:number):string{
  validName(name);
  if(!Number.isInteger(port)||port<1025||port>65535)return failure();
  return JSON.stringify({
    log:{disabled:true},
    inbounds:[{type:'tun',tag:'qa-tun',interface_name:name,address:[TEST_ADDRESS+'/30'],mtu:1280,auto_route:false,strict_route:false,auto_redirect:false,dns_mode:'disabled',stack:'system'}],
    outbounds:[{type:'direct',tag:'qa-loopback'}],
    route:{rules:[
      {inbound:['qa-tun'],ip_cidr:[TEST_DESTINATION+'/32'],port:[port],action:'route',outbound:'qa-loopback',override_address:'127.0.0.1',override_port:port},
      {action:'reject'},
    ],final:'qa-loopback'},
  });
}
function sameAdapter(a:Adapter,b:Adapter):boolean{return a.index===b.index&&a.guid.toLowerCase()===b.guid.toLowerCase()&&a.name===b.name;}
/** Prove only one new adapter plus the exact test address; no unrelated mutation or IPv6/DNS/global route. */
export function proveOwnedTun(before:Snapshot,during:Snapshot,name:string):Ownership{
  baseline(before,name);
  const added=during.adapters.filter(a=>!before.adapters.some(b=>sameAdapter(a,b)));
  if(added.length!==1||added[0].name!==name||before.adapters.some(b=>b.index===added[0].index||b.guid.toLowerCase()===added[0].guid.toLowerCase()))return failure();
  const own=added[0];const addresses=during.addresses.filter(a=>a.index===own.index);
  if(addresses.length!==1||addresses[0].address!==TEST_ADDRESS||addresses[0].prefixLength!==30||addresses[0].family!=='IPv4'||addresses[0].store!=='ActiveStore')return failure();
  const ownership:Ownership={...own,createdAddress:TEST_ADDRESS};
  ownedCleanupPlan(before,during,ownership);
  if(!during.routes.some(r=>r.index===own.index&&r.prefix===TEST_PREFIX&&r.family==='IPv4'&&r.store==='ActiveStore'))return failure();
  return ownership;
}
/** Remove only exact proven owned route/address rows; any foreign/default/IPv6/persistent mutation blocks cleanup. */
export function ownedCleanupPlan(before:Snapshot,current:Snapshot,own:Ownership):Cleanup{
  baseline(before,own.name);
  if(own.createdAddress!==TEST_ADDRESS||!current.adapters.some(a=>sameAdapter(a,own)))return failure();
  if(!same(before.adapters,current.adapters.filter(a=>!sameAdapter(a,own))))return failure();
  if(before.proxyDigest!==current.proxyDigest||before.winHttpDigest!==current.winHttpDigest)return failure();
  if(!same(before.routes,current.routes.filter(r=>r.index!==own.index))||!same(before.addresses,current.addresses.filter(a=>a.index!==own.index))||!same(before.dns,current.dns.filter(d=>d.index!==own.index)))return failure();
  const routes=current.routes.filter(r=>r.index===own.index),addresses=current.addresses.filter(a=>a.index===own.index),dns=current.dns.filter(d=>d.index===own.index);
  if(routes.some(r=>r.family!=='IPv4'||r.store!=='ActiveStore'||!qaRoutes.has(r.prefix)||r.nextHop!=='0.0.0.0'))return failure();
  if(addresses.some(a=>a.family!=='IPv4'||a.store!=='ActiveStore'||a.address!==TEST_ADDRESS||a.prefixLength!==30)||addresses.length>1)return failure();
  if(dns.some(d=>d.servers.length!==0))return failure();
  return {route:routes,address:addresses};
}
/** A residual adapter, address or route is a failure, never an excuse for a broad OS reset. */
export function verifyTunRollback(before:Snapshot,after:Snapshot):void{if(!stateSame(before,after))failure();}
export type TransportProof={interfaceIndex:number;source:string;destination:string;routeInterfaceIndex:number;routePrefix:string;routeNextHop:string;selectedSource:string};
export function proveBoundTransport(before:Snapshot,current:Snapshot,owner:Ownership,proof:TransportProof):void{
  const verified=proveOwnedTun(before,current,owner.name);
  if(!sameAdapter(verified,owner)||!Number.isInteger(proof.interfaceIndex)||proof.interfaceIndex<=0||proof.interfaceIndex>0xffffff||
    proof.interfaceIndex!==owner.index||proof.source!==TEST_ADDRESS||proof.destination!==TEST_DESTINATION||
    proof.routeInterfaceIndex!==owner.index||proof.routePrefix!==TEST_PREFIX||proof.routeNextHop!=='0.0.0.0'||proof.selectedSource!==TEST_ADDRESS)failure();
}
