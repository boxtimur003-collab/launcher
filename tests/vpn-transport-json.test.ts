import {test} from 'node:test';
import assert from 'node:assert/strict';
import {generateOfflineCoreConfig} from '../src/main/vpn/coreConfig';
import {generateAccountVpnKey,sealAccountProfile,openAccountProfile,ACCOUNT_VPN_SYNC_ENABLED} from '../src/main/vpn/accountVaultCryptoDraft';
import {WINDOWS_CORE_ENABLED} from '../src/main/vpn/coreProvenance';
import {inspectVpnLink} from '../src/shared/vpnPreview';
import {isUnsupportedXhttpProfile} from '../src/shared/vpnJsonProfile';
import {DEFAULT_ROUTING} from '../src/shared/vpnPlan';
const id='11111111-2222-4333-8444-555555555555',key=Buffer.alloc(32,5).toString('base64url'),token='synthetic-profile-only';
const server={server:'vpn.example.com',server_port:443};
const tls={enabled:true,server_name:'front.example.com',insecure:false};
const reality={...tls,utls:{enabled:true,fingerprint:'chrome'},reality:{enabled:true,public_key:key,short_id:'0123abcd'}};
const vless={type:'vless',...server,uuid:id,tls:reality};
const xray={protocol:'vless',settings:{vnext:[{address:server.server,port:443,users:[{id,encryption:'none'}]}]},streamSettings:{network:'raw',security:'reality',realitySettings:{serverName:tls.server_name,fingerprint:'chrome',publicKey:key,shortId:'0123abcd'}}};
const hy2={type:'hysteria2',...server,password:token,tls};
const xhy={protocol:'hysteria',settings:{version:2,address:server.server,port:443},streamSettings:{network:'hysteria',security:'tls',tlsSettings:{serverName:tls.server_name,allowInsecure:false},hysteriaSettings:{version:2,auth:token}}};
const uri='vless://'+id+'@'+server.server+':443?security=reality&encryption=none&type=grpc&serviceName=fixture&sni='+tls.server_name+'&fp=chrome&pbk='+key+'&sid=0123abcd';
const out=(profile:unknown)=>{const c=JSON.parse(generateOfflineCoreConfig(typeof profile==='string'?profile:JSON.stringify(profile),DEFAULT_ROUTING));assert.deepEqual(c.inbounds,[]);assert.deepEqual(c.log,{disabled:true});assert.equal(c.outbounds.length,2);return c.outbounds[1];};
const generic=/Профиль или правила не поддерживаются проверенным ядром/;
const deny=(p:unknown)=>assert.throws(()=>out(p),generic);
test('synthetic TCP and gRPC VLESS REALITY map exact single outbound without listeners or logs',()=>{
 const raw=out(vless);assert.deepEqual(raw,{...server,tag:'profile',domain_resolver:'local',type:'vless',uuid:id,tls:reality});
 assert.deepEqual(out(xray),raw);assert.deepEqual(out({outbounds:[vless]}),raw);
 assert.deepEqual(out({...vless,flow:'xtls-rprx-vision'}),{...raw,flow:'xtls-rprx-vision'});
 const expected={...raw,transport:{type:'grpc',service_name:'fixture'}};
 assert.deepEqual(out({...vless,transport:{type:'grpc',service_name:'fixture'}}),expected);
 assert.deepEqual(out(uri),expected);
 assert.deepEqual(out({...xray,streamSettings:{...xray.streamSettings,network:'grpc',grpcSettings:{serviceName:'fixture',multiMode:false}}}),expected);
 assert.deepEqual(out({...xray,streamSettings:{...xray.streamSettings,realitySettings:{serverName:tls.server_name,fingerprint:'chrome',password:key,shortId:'0123abcd'}}}),raw);
 assert.deepEqual(inspectVpnLink(JSON.stringify(vless)),{ok:true,protocol:'VLESS'});
});
test('Hysteria v1 and v2 are distinct; documented Xray hysteria + version 2 + auth maps only to v2',()=>{
 const hy1={type:'hysteria',...server,auth_str:token,up_mbps:25,down_mbps:50,tls};
 assert.deepEqual(out(hy1),{...hy1,tag:'profile',domain_resolver:'local'});
 assert.deepEqual(out(hy2),{...hy2,tag:'profile',domain_resolver:'local'});assert.deepEqual(out(xhy),out(hy2));
 assert.deepEqual(inspectVpnLink(JSON.stringify(hy1)),{ok:true,protocol:'Hysteria'});assert.deepEqual(inspectVpnLink(JSON.stringify(xhy)),{ok:true,protocol:'Hysteria2'});
});
test('XHTTP and SplitHTTP explicitly rejected, no fallback to raw TCP or plain HTTP',()=>{
 const inputs=[uri.replace('type=grpc','type=xhttp'),uri.replace('type=grpc','type=splithttp'),JSON.stringify({...vless,transport:{type:'xhttp',path:'/fixture'}}),JSON.stringify({...xray,streamSettings:{...xray.streamSettings,network:'xhttp',xhttpSettings:{path:'/fixture'}}})];
 for(const input of inputs){assert.equal(isUnsupportedXhttpProfile(input),true);assert.throws(()=>out(input),{message:'XHTTP не поддерживается ядром sing-box 1.14.11.'});}
});
test('ambiguous/full configs, duplicate keys, unsafe TLS, unsupported transports, path and auth options are refused',()=>{
 for(const p of [{outbounds:[vless,hy2]},{outbounds:[vless],inbounds:[]},{...vless,tag:'other'},{...vless,dialer:{detour:'evil'}},{...vless,server:'127.0.0.1'},{...vless,tls:{...reality,insecure:true}},{...vless,tls:{...reality,certificate_path:'fixture.pem'}},{...vless,tls:{...reality,reality:{...reality.reality,private_key:'secret'}}},{...vless,transport:{type:'grpc',service_name:'/bad'}},{...vless,transport:{type:'grpc',service_name:'ok',idle_timeout:'1s'}},{...vless,transport:{type:'http',path:'/x'}},{...vless,flow:'xtls-rprx-vision',transport:{type:'grpc',service_name:'ok'}},{...xray,streamSettings:{...xray.streamSettings,network:'grpc',grpcSettings:{serviceName:'ok',multiMode:true}}},{...xray,streamSettings:{...xray.streamSettings,realitySettings:{...xray.streamSettings.realitySettings,password:key}}},{...xray,settings:{vnext:[]}},{...hy2,password:''},{...hy2,tls:reality},{...hy2,server_ports:['1:65535']},{...hy2,realm:{server_url:'https://example.com'}},{...hy2,password:token+'\n'},{...xhy,settings:{...xhy.settings,version:1}},{...xhy,streamSettings:{...xhy.streamSettings,hysteriaSettings:{version:1,auth:token}}},{...xhy,streamSettings:{...xhy.streamSettings,tlsSettings:{serverName:tls.server_name,allowInsecure:true}}},uri+'&mode=multi',uri+'&serviceName=duplicate',uri+'&flow=xtls-rprx-vision',uri.replace('serviceName=fixture','serviceName=%2Ffixture'),uri.replace('&serviceName=fixture',''),'{"type":"vless","type":"vless"}', '{"outbounds":['+JSON.stringify(vless)+'],"__proto__":{}}',JSON.stringify(vless)+' {}','['+JSON.stringify(vless)+']',JSON.stringify(vless).replace('"uuid":','"u\\u0075id":"bad","uuid":'),'{"type":'+ '['.repeat(100)+'0'+']'.repeat(100)+'}'])deny(p);
});
test('valid JSON profile encrypted with account AAD; wrong UID, revision or unsupported profile cannot be sealed/opened',()=>{
 const uid='fixture-account',profileId='a'.repeat(32),keyId='b'.repeat(32),bind={uid,profileId,keyId,revision:1};const k=generateAccountVpnKey();
 try{const p={id:profileId,protocol:'Hysteria2',link:JSON.stringify(xhy)},envelope=sealAccountProfile(k,bind,p);assert(!JSON.stringify(envelope).includes(token));assert.deepEqual(openAccountProfile(k,bind,envelope),p);
 for(const binding of [{...bind,uid:'other-account'},{...bind,revision:2}])assert.throws(()=>openAccountProfile(k,binding,envelope),/Защищённые данные/);
 for(const bad of [{...p,protocol:'Hysteria'},{...p,link:JSON.stringify({...xhy,settings:{...xhy.settings,version:1}})}])assert.throws(()=>sealAccountProfile(k,bind,bad),/Защищённые данные/);
 }finally{k.fill(0);}
 assert.equal(WINDOWS_CORE_ENABLED,false);assert.equal(ACCOUNT_VPN_SYNC_ENABLED,false);
});
