import {test} from 'node:test';
import assert from 'node:assert/strict';
import {generateXrayXhttpOutboundDraft as draft,classifyXrayXhttpDraft as classify,XRAY_XHTTP_DRAFT_GATE as gate} from '../src/main/vpn/xrayXhttpDraft';
import {isUnsupportedXhttpProfile} from '../src/shared/vpnJsonProfile';
// IANA reserved example domains; synthetic values only; never dial them.
const id='11111111-2222-4333-8444-555555555555';
const key=Buffer.alloc(32,0x37).toString('base64url');
const base='vless://'+id+'@Endpoint.Example.com:8443?type=xhttp&security=reality&encryption=none&sni=Identity.Example.net&fp=chrome&pbk='+key+'&sid=Aa01&host=Host.Example.org&path=%2Ffixture%2Froute%2F&mode=stream-up&spx=%2Fseed#Synthetic%20label';
const json=()=>({
 protocol:'vless',
 settings:{vnext:[{address:'Endpoint.Example.com',port:8443,users:[{id,encryption:'none'}]}]},
 streamSettings:{network:'xhttp',security:'reality',xhttpSettings:{host:'Host.Example.org',path:'/fixture/route/',mode:'stream-up'},
   realitySettings:{serverName:'Identity.Example.net',fingerprint:'chrome',password:key,shortId:'Aa01',spiderX:'/seed'}},
});
const bad=(value:unknown)=>{assert.throws(()=>draft(value),e=>e instanceof Error&&e.message==='Неподдерживаемый XHTTP профиль. Подключение недоступно.');assert.deepEqual(classify(value),{ok:false});};
test('exact synthetic URI and single JSON map to the same disabled draft without normalizing endpoint details',()=>{
 const a=draft(base),b=draft(JSON.stringify(json()));assert.deepEqual(a,b);assert.equal(a.backend,'xray');assert.equal(a.status,'offline-only-disabled');
 assert.deepEqual(a.outbound.settings,{address:'Endpoint.Example.com',port:8443,id,encryption:'none'});
 assert.equal(Object.hasOwn(a.outbound.settings,'vnext'),false);
 const current={...json(),settings:{address:'Endpoint.Example.com',port:8443,id,encryption:'none'}};
 assert.deepEqual(draft(JSON.stringify(current)),a);
 assert.deepEqual(a.outbound.streamSettings.xhttpSettings,{host:'Host.Example.org',path:'/fixture/route/',mode:'stream-up'});
 assert.ok(a.outbound.streamSettings.security==='reality');
 assert.deepEqual(a.outbound.streamSettings.realitySettings,{serverName:'Identity.Example.net',fingerprint:'chrome',password:key,shortId:'Aa01',spiderX:'/seed'});
 assert.equal(JSON.stringify(a).includes('Synthetic'),false);
 assert.ok(Object.isFrozen(a.outbound.streamSettings.realitySettings));
});
test('upstream aliases and four exact modes, no implicit host substitution',()=>{
 const alias=JSON.stringify(json()).replace('"network":"xhttp"','"network":"splithttp"').replace('"xhttpSettings"','"splithttpSettings"').replace('"password"','"publicKey"');
 assert.deepEqual(draft(alias),draft(base));assert.deepEqual(draft(base.replace('type=xhttp','type=splithttp')),draft(base));
 for(const mode of ['auto','packet-up','stream-up','stream-one']){
  assert.equal(draft(base.replace('mode=stream-up','mode='+mode)).outbound.streamSettings.xhttpSettings.mode,mode);
 }
 assert.equal(Object.hasOwn(draft(base.replace('&host=Host.Example.org','')).outbound.streamSettings.xhttpSettings,'host'),false);
 assert.equal(draft(base.replace('host=Host.Example.org','host=')).outbound.streamSettings.xhttpSettings.host,'');
});
test('JSON only one outbound, rejects duplicate keys, aliases, arbitrary wrappers and nested settings',()=>{
 const p=json();
 assert.deepEqual(draft(JSON.stringify({outbounds:[p]})),draft(base));
 for(const value of [
  JSON.stringify({outbounds:[p,p]}),JSON.stringify({outbounds:[p],inbounds:[]}),JSON.stringify({...p,routing:{}}),
  JSON.stringify({...p,settings:{...p.settings,address:'Endpoint.Example.com',port:8443,id,encryption:'none'}}),
  JSON.stringify({...p,settings:{address:'Endpoint.Example.com',port:8443,id,encryption:'none',users:[]}}),
  JSON.stringify({...p,streamSettings:{...p.streamSettings,splithttpSettings:p.streamSettings.xhttpSettings}}),
  JSON.stringify({...p,streamSettings:{...p.streamSettings,realitySettings:{...p.streamSettings.realitySettings,publicKey:key}}}),
  JSON.stringify({...p,streamSettings:{...p.streamSettings,xhttpSettings:{...p.streamSettings.xhttpSettings,downloadSettings:{address:'another.example.com'}}}}),
  JSON.stringify({...p,streamSettings:{...p.streamSettings,xhttpSettings:{...p.streamSettings.xhttpSettings,extra:{}}}}),
  JSON.stringify({...p,streamSettings:{...p.streamSettings,xhttpSettings:{...p.streamSettings.xhttpSettings,headers:{}}}}),
  JSON.stringify({...p,streamSettings:{...p.streamSettings,xhttpSettings:{...p.streamSettings.xhttpSettings,h2Params:{}}}}),
  JSON.stringify(p).replace('"mode":"stream-up"','"mode":"stream-up","mode":"auto"'),
  JSON.stringify(p).replace('"protocol":"vless"','"protocol":"vless","__proto__":{}'),
 ])bad(value);
});
test('URI rejects unknown or duplicate keys, malformed encoding, nested payloads, wrong transport/security and flow',()=>{
 for(const item of [
  base.replace('mode=stream-up','mode=stream-up&mode=auto'),base.replace('mode=stream-up','mode=stream-up&extra=%7B%7D'),
  base.replace('mode=stream-up','mode=stream-up&downloadSettings=x'),base.replace('mode=stream-up','mode=stream-up&allowInsecure=1'),
  base.replace('mode=stream-up','mode=stream-up&%6dode=auto'),base.replace('mode=stream-up','mode=unknown'),
  base.replace('mode=stream-up','mode=stream-up&flow=xtls-rprx-vision'),
  base.replace('security=reality','security=tls'),base.replace('type=xhttp','type=http'),base.replace('type=xhttp','type=grpc'),
  base.replace('encryption=none','encryption=mlkem'),base.replace('mode=stream-up','mode=stream-up&fp=chrome'),
  base.replace('path=%2Ffixture%2Froute%2F','path=%zz'),base.replace('path=%2Ffixture%2Froute%2F','path=%252Ffixture'),
  base.replace('path=%2Ffixture%2Froute%2F','path=%2Fa%2F..%2Fb'),base.replace('path=%2Ffixture%2Froute%2F','path=%2Fa%3Fq%3D1'),
  base.replace('path=%2Ffixture%2Froute%2F','path=%2Fa+b'),base.replace('path=%2Ffixture%2Froute%2F','path=%2F%2Fother'),
 ])bad(item);
});
test('invalid/synthetic boundary cases fail closed without inferred endpoints or authentication values',()=>{
 for(const item of [
  base.replace('Endpoint.Example.com','127.0.0.1'),base.replace('Endpoint.Example.com','localhost.local'),base.replace('Endpoint.Example.com','host.invalid'),
  base.replace('8443','00080'),base.replace('8443','65536'),base.replace('sni=Identity.Example.net&',''),
  base.replace('fp=chrome','fp=firefox'),base.replace('sid=Aa01','sid='),base.replace('sid=Aa01','sid=abc'),
  base.replace(key,'x'),base.replace(key,Buffer.alloc(32).toString('base64url')),
  base.replace('mode=stream-up&',''),base.replace('path=%2Ffixture%2Froute%2F&',''),
  base.replace(id,'not-a-uuid'),base+'a'.repeat(8192),null,{},'https://example.com/sub',
 ])bad(item);
});
test('classification has only fixed statuses, no config, auth or network/runtime launch; sing-box refusal remains separate',()=>{
 assert.equal(isUnsupportedXhttpProfile(base),true);
 assert.deepEqual(classify(base),{ok:true,backend:'xray',transport:'xhttp',security:'reality',status:'offline-only-disabled'});
 const publicResult=JSON.stringify(classify(base));for(const secret of [key,id,'Endpoint.Example.com','Aa01'])assert.equal(publicResult.includes(secret),false);
 assert.equal(gate.enabled,false);assert.equal(gate.approvedBinarySha256,null);assert.equal(gate.trustedAccountLeaseAvailable,false);
 assert.deepEqual(Object.keys(draft(base)).sort(),['backend','outbound','status']);
 const fragment=JSON.stringify(draft(base).outbound);for(const field of ['inbounds','outbounds','routing','direct','listen','dns'])assert.equal(fragment.includes('"'+field+'"'),false);
});


const tlsUri='vless://'+id+'@Endpoint.Example.com:8443?type=xhttp&security=tls&encryption=none&sni=Identity.Example.net&fp=chrome&host=Host.Example.org&path=%2Ffixture%2Froute%2F&mode=stream-up&alpn=h2%2Chttp%2F1.1';
const tlsJson=()=>({...json(),settings:{address:'Endpoint.Example.com',port:8443,id,encryption:'none'},streamSettings:{
 network:'xhttp',security:'tls',xhttpSettings:{host:'Host.Example.org',path:'/fixture/route/',mode:'stream-up'},
 tlsSettings:{serverName:'Identity.Example.net',allowInsecure:false,fingerprint:'chrome',alpn:['h2','http/1.1']},
}});
test('separate XHTTP TLS URI and flat JSON agree; trusted cert validation never disabled',()=>{
 const a=draft(tlsUri),b=draft(JSON.stringify(tlsJson()));assert.deepEqual(a,b);
 assert.ok(a.outbound.streamSettings.security==='tls');
 assert.deepEqual(a.outbound.streamSettings.tlsSettings,{serverName:'Identity.Example.net',allowInsecure:false,fingerprint:'chrome',alpn:['h2','http/1.1']});
 assert.equal(Object.hasOwn(a.outbound.streamSettings,'realitySettings'),false);
 assert.deepEqual(classify(tlsUri),{ok:true,backend:'xray',transport:'xhttp',security:'tls',status:'offline-only-disabled'});
 assert.equal(JSON.stringify(classify(tlsUri)).includes(id),false);
});
test('TLS preserves exactly supplied ALPN order and omission, no fallback on parse failure',()=>{
 const omitted=draft(tlsUri.replace('&alpn=h2%2Chttp%2F1.1','').replace('&fp=chrome',''));
 assert.ok(omitted.outbound.streamSettings.security==='tls');
 assert.deepEqual(omitted.outbound.streamSettings.tlsSettings,{serverName:'Identity.Example.net',allowInsecure:false});
 const reverse=draft(tlsUri.replace('h2%2Chttp%2F1.1','http%2F1.1%2Ch2'));
 assert.ok(reverse.outbound.streamSettings.security==='tls');
 assert.deepEqual(reverse.outbound.streamSettings.tlsSettings.alpn,['http/1.1','h2']);
 for(const m of ['auto','packet-up','stream-up','stream-one'])
  assert.equal(draft(tlsUri.replace('mode=stream-up','mode='+m)).outbound.streamSettings.xhttpSettings.mode,m);
});
test('TLS rejects insecure, mixed REALITY, unknown trust settings and unsupported ALPN',()=>{
 const p=tlsJson();
 for(const item of [
  tlsUri+'&insecure=1',tlsUri+'&allowInsecure=0',tlsUri+'&allowInsecure=1',tlsUri+'&pbk='+key,tlsUri+'&sid=aa',tlsUri+'&spx=%2F',
  tlsUri+'&pcs=abc',tlsUri+'&vcn=other.example.com',tlsUri+'&ech=x',tlsUri.replace('alpn=h2%2Chttp%2F1.1','alpn=h3'),
  tlsUri.replace('alpn=h2%2Chttp%2F1.1','alpn=h2%2Ch2'),tlsUri.replace('alpn=h2%2Chttp%2F1.1','alpn=FromMitM'),
  tlsUri.replace('sni=Identity.Example.net&',''),tlsUri.replace('fp=chrome','fp=unsafe'),
  JSON.stringify({...p,streamSettings:{...p.streamSettings,realitySettings:json().streamSettings.realitySettings}}),
  ...[
   {allowInsecure:true},{allowInsecure:'false'},{verifyPeerCertByName:'other.example.com'},{pinnedPeerCertSha256:'00'},
   {certificates:[]},{disableSystemRoot:true},{useSystemCA:true},{echConfigList:'x'},{masterKeyLog:'x'},
   {alpn:['h3']},{alpn:[]},{alpn:'h2'},{alpn:['h2','h2']},{fingerprint:'unsafe'},
  ].map(extra=>JSON.stringify({...p,streamSettings:{...p.streamSettings,tlsSettings:{...p.streamSettings.tlsSettings,...extra}}})),
 ])bad(item);
});
