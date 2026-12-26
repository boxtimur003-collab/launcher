import {test} from 'node:test';
import assert from 'node:assert/strict';
import {TUN_CONFIG_DRAFT_ENABLED,tunDraftPlanDigest,createDisabledTunConfigDraft,type TunDraftPlan,type TunStoredProfile,type TunDraftVerifier} from '../src/main/vpn/tunConfigDraft';
import {CORE_VERSION} from '../src/main/vpn/coreProvenance';
const routing={mode:'tun',defaultAction:'direct',rules:[{kind:'domain',value:'example.com',action:'vpn'},{kind:'app',value:'game.exe',action:'block'}]} as const;
const plan:TunDraftPlan={version:1,engineVersion:CORE_VERSION,sessionId:'a'.repeat(32),profileId:'b'.repeat(32),profileRevision:'c'.repeat(32),routing:{mode:routing.mode,defaultAction:routing.defaultAction,rules:routing.rules.map(r=>({...r}))},interface:{name:'TimorTun-abcdef12',address:'10.77.0.1/30'},upstream:{serverIp:'11.22.33.44',egressInterface:'Ethernet',sourceIp:'192.168.1.10',endpointProofId:'d'.repeat(32)},targets:[{ruleIndex:0,destination:'12.34.56.78/32',ports:[80,443],processPath:null,selectionProofId:'e'.repeat(32)},{ruleIndex:1,destination:'13.35.57.79/32',ports:[443],processPath:'C:\\Games\\game.exe',selectionProofId:'f'.repeat(32)}],scopeProofId:'1'.repeat(32)};
const stored:TunStoredProfile={profile:{id:plan.profileId,protocol:'VLESS'},revision:plan.profileRevision,link:'vless://11111111-2222-4333-8444-555555555555@vpn.example.com:443?security=tls&encryption=none&type=tcp',routing:plan.routing};
// Pure fixture only; public-looking literals are inert strings, never resolved or contacted.
const proof:TunDraftVerifier={verifyConsent:()=>true,verifyCurrentStoredProfile:()=>true,verifyUpstream:(_p,host,port)=>host==='vpn.example.com'&&port===443,verifyTarget:()=>true,verifyScope:()=>true};
const consent=(p=plan)=>({sessionId:p.sessionId,planDigest:tunDraftPlanDigest(p),issuedAt:1000,expiresAt:2000,proofId:'2'.repeat(32)});
const make=(p=plan,s=stored,v=proof)=>createDisabledTunConfigDraft(p,s,consent(p),1500,v);
test('hard-disabled separate draft only, pin egress/upstream/target, logical AND and terminal reject',()=>{
 assert.equal(TUN_CONFIG_DRAFT_ENABLED,false);const d=make();assert.equal(d.status,'disabled-schema-draft');assert.equal(d.nativeProofRequired,true);
 assert.equal('inbounds' in d,false);assert.equal('outbounds' in d,false);assert.equal('dns' in d,false);
 assert.deepEqual(d.proposedInbound,{type:'tun',tag:'timor-selective',interface_name:'TimorTun-abcdef12',address:['10.77.0.1/30'],mtu:1280,dns_mode:'disabled',auto_route:false,strict_route:false,auto_redirect:false,stack:'system'});
 assert.equal(d.proposedOutbound.server,'11.22.33.44');assert.equal(d.proposedOutbound.bind_interface,'Ethernet');assert.equal(d.proposedOutbound.inet4_bind_address,'192.168.1.10');assert.equal('domain_resolver' in d.proposedOutbound,false);
 assert.deepEqual(d.proposedOutbound.tls,{enabled:true,server_name:'vpn.example.com',insecure:false});assert.equal(d.proposedRoute.auto_detect_interface,false);
 assert.deepEqual(d.proposedRoute.rules.map(r=>r.action),['sniff','route','reject','reject']);assert.deepEqual(d.proposedRoute.rules.at(-1),{action:'reject'});
 const domain=d.proposedRoute.rules[1];assert(domain.action==='route'&&domain.type==='logical');assert.equal(domain.mode,'and');assert.equal(domain.outbound,'profile');assert.equal(domain.override_address,'12.34.56.78');assert.deepEqual(domain.rules[0].ip_cidr,['12.34.56.78/32']);assert.deepEqual(domain.rules[1].domain_suffix,['.example.com']);assert.deepEqual(domain.rules[1].domain,['example.com']);assert.deepEqual(domain.rules[1].protocol,['http','tls']);
 const app=d.proposedRoute.rules[2];assert('type' in app&&app.type==='logical');assert.deepEqual(app.rules[1].process_path,['C:\\Games\\game.exe']);assert(!JSON.stringify(d.proposedRoute).includes('"outbound":"direct"'));
});
test('stale consent, profile revision/rules, unproved scope/target/upstream fail closed',()=>{
 assert.throws(()=>createDisabledTunConfigDraft(plan,stored,consent(),2000,proof));
 assert.throws(()=>createDisabledTunConfigDraft(plan,stored,{...consent(),planDigest:'a'.repeat(64)},1500,proof));
 assert.throws(()=>make(plan,{...stored,revision:'9'.repeat(32)}));assert.throws(()=>make(plan,{...stored,routing:{...plan.routing,rules:[]}}));
 for(const field of ['verifyConsent','verifyCurrentStoredProfile','verifyScope','verifyTarget','verifyUpstream'] as const)assert.throws(()=>make(plan,stored,{...proof,[field]:()=>false}));
 assert.throws(()=>make(plan,{...stored,link:'https://vpn.example.com/subscription'}));assert.throws(()=>make(plan,{...stored,link:stored.link+'&allowInsecure=1'}));
});
test('unsupported broad/default/direct/DNS/LAN/IPv6, duplicate coverage, basename-only and unsafe egress rejected',()=>{
 const badTarget=(patch:Partial<TunDraftPlan['targets'][number]>)=>({...plan,targets:[{...plan.targets[0],...patch},plan.targets[1]]});
 for(const destination of ['0.0.0.0/0','12.34.56.0/24','::1/128','127.0.0.1/32','192.168.1.1/32','198.18.0.2/32','11.22.33.44/32','13.35.57.79/32'])assert.throws(()=>tunDraftPlanDigest(badTarget({destination})));
 assert.throws(()=>tunDraftPlanDigest(badTarget({ports:[53]})));assert.throws(()=>tunDraftPlanDigest(badTarget({ports:[1234]})));
 assert.throws(()=>tunDraftPlanDigest({...plan,targets:[plan.targets[0],{...plan.targets[1],processPath:null}]}));assert.throws(()=>tunDraftPlanDigest({...plan,targets:[plan.targets[0],{...plan.targets[1],processPath:'C:\\Games\\..\\game.exe'}]}));
 assert.throws(()=>tunDraftPlanDigest({...plan,targets:[plan.targets[0]]}));assert.throws(()=>tunDraftPlanDigest({...plan,routing:{...plan.routing,defaultAction:'vpn'}}));assert.throws(()=>tunDraftPlanDigest({...plan,routing:{...plan.routing,rules:[{...plan.routing.rules[0],action:'direct'},plan.routing.rules[1]]}}));
 assert.throws(()=>tunDraftPlanDigest({...plan,upstream:{...plan.upstream,egressInterface:plan.interface.name}}));assert.throws(()=>tunDraftPlanDigest({...plan,upstream:{...plan.upstream,sourceIp:'10.77.0.2'}}));
});
