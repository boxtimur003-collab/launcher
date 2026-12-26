import {test} from 'node:test';
import assert from 'node:assert/strict';
import {generateLocalProxyConfig,newProxyCredentials} from '../src/main/vpn/proxyConfig';
import {makeDormantWindowsProxy,nativeProxyEnabled,WINDOWS_SYSTEM_TUN_PROVEN} from '../src/main/vpn/windowsProxyRuntime';
import {DEFAULT_ROUTING} from '../src/shared/vpnPlan';
const link='vless://11111111-2222-4333-8444-555555555555@vpn.example.com:443?security=tls&encryption=none&type=tcp';
test('local core configuration binds authenticated loopback only; no system proxy/TUN, no arbitrary mode',()=>{
 const credentials=newProxyCredentials(49152),other=newProxyCredentials(49152);assert.notEqual(credentials.password,other.password);
 const config=JSON.parse(generateLocalProxyConfig(link,DEFAULT_ROUTING,credentials));assert.deepEqual(config.inbounds,[{type:'mixed',tag:'local-proxy',listen:'127.0.0.1',listen_port:49152,users:[{username:credentials.username,password:credentials.password}],set_system_proxy:false}]);assert.equal(config.log.disabled,true);
 assert.throws(()=>generateLocalProxyConfig(link,{...DEFAULT_ROUTING,mode:'tun'},credentials));assert.throws(()=>generateLocalProxyConfig(link,DEFAULT_ROUTING,{...credentials,port:0}));assert.throws(()=>generateLocalProxyConfig(link,DEFAULT_ROUTING,{...credentials,password:'x'}));
});
test('native connection and TUN are unavailable; attempted request does not touch consent, config or network',async()=>{
 const runtime=makeDormantWindowsProxy();assert.equal(nativeProxyEnabled(),false);assert.equal(WINDOWS_SYSTEM_TUN_PROVEN,false);assert.deepEqual(runtime.status(),{available:false,state:'unavailable'});
 let calls=0;assert.equal(await runtime.connect({plan:{profile:{id:'a'.repeat(32),protocol:'VLESS'},routing:DEFAULT_ROUTING},config:async()=>{calls++;return '{}';}},async()=>{calls++;return true;}),false);assert.equal(calls,0);assert.equal(runtime.credentials(),null);assert.equal(await runtime.revoke(),true);
});
