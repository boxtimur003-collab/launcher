import {test} from 'node:test';
import assert from 'node:assert/strict';
import {classifyVpnProfileBackendDraft,VPN_PROVIDER_DISPATCH_ENABLED} from '../src/main/vpn/profileBackendDraft';
import {generateOfflineCoreConfig} from '../src/main/vpn/coreConfig';
import {generateAccountVpnKey,sealAccountProfile,openAccountProfile,ACCOUNT_VPN_SYNC_ENABLED} from '../src/main/vpn/accountVaultCryptoDraft';
import {XRAY_XHTTP_DRAFT_GATE,generateXrayXhttpOutboundDraft} from '../src/main/vpn/xrayXhttpDraft';
import {DEFAULT_ROUTING} from '../src/shared/vpnPlan';
const uid='11111111-2222-4333-8444-555555555555',key=Buffer.alloc(32,5).toString('base64url'),name='front.example.com';
const tcp='vless://'+uid+'@vpn.example.com:443?security=reality&encryption=none&type=tcp&sni='+name+'&fp=chrome&pbk='+key+'&sid=0123abcd';
const xhr=tcp.replace('type=tcp','type=xhttp')+'&path=%2Ffixture&mode=packet-up';
const xtls=xhr.replace('security=reality','security=tls').replace('&pbk='+key+'&sid=0123abcd','');
const flat={protocol:'vless',settings:{address:'vpn.example.com',port:443,id:uid,encryption:'none'},streamSettings:{network:'raw',security:'reality',realitySettings:{serverName:name,fingerprint:'chrome',password:key,shortId:'0123abcd'}}};
const sing=(transport:string)=>({ok:true,backend:'sing-box',protocol:'VLESS',transport,status:'offline-only-disabled'});
test('terminal classification selects only the explicit engine; unsupported XHTTP cannot downgrade',()=>{
 assert.deepEqual(classifyVpnProfileBackendDraft(tcp),sing('tcp'));assert.deepEqual(classifyVpnProfileBackendDraft(tcp.replace('type=tcp','type=grpc')+'&serviceName=fixture'),sing('grpc'));
 assert.deepEqual(classifyVpnProfileBackendDraft(JSON.stringify(flat)),sing('tcp'));
 const normalized=(s:string)=>JSON.parse(generateOfflineCoreConfig(s,DEFAULT_ROUTING));assert.deepEqual(normalized(JSON.stringify(flat)),normalized(tcp));
 assert.deepEqual(classifyVpnProfileBackendDraft(xhr),{ok:true,backend:'xray',protocol:'VLESS',transport:'xhttp',security:'reality',status:'offline-only-disabled'});
 assert.deepEqual(classifyVpnProfileBackendDraft(xtls),{ok:true,backend:'xray',protocol:'VLESS',transport:'xhttp',security:'tls',status:'offline-only-disabled'});
 for(const p of [xhr,xtls])assert.throws(()=>generateOfflineCoreConfig(p,DEFAULT_ROUTING),/XHTTP не поддерживается/);assert.equal(generateXrayXhttpOutboundDraft(xhr).backend,'xray');
 for(const invalid of [xhr.replace('security=reality','security=tls'),xtls+'&allowInsecure=true',xtls+'&pbk='+key,xtls+'&alpn=h2%2Ch2',xtls+'&mode=multi',xhr+'&mode=auto',xhr.replace('mode=packet-up','mode=unknown'),xhr.replace('path=%2Ffixture','path=%2F..%2Ffixture'),tcp+'&type=xhttp',JSON.stringify({...flat,settings:{...flat.settings,vnext:[]}})])assert.deepEqual(classifyVpnProfileBackendDraft(invalid),{ok:false});
 assert.deepEqual(classifyVpnProfileBackendDraft('https://vpn.example.com/synthetic'),{ok:true,backend:null,protocol:'Подписка',transport:null,status:'subscription-unavailable'});
 assert.equal(VPN_PROVIDER_DISPATCH_ENABLED,false);assert.equal(XRAY_XHTTP_DRAFT_GATE.enabled,false);assert.equal(XRAY_XHTTP_DRAFT_GATE.approvedBinarySha256,null);assert.equal(ACCOUNT_VPN_SYNC_ENABLED,false);
});
test('account-encrypted XHTTP draft keeps raw material only in AAD-bound encrypted record, never in redacted classification',()=>{
 const id='a'.repeat(32),binding={uid:'fixture-account',keyId:'b'.repeat(32),profileId:id,revision:1};const k=generateAccountVpnKey();
 try{
 for(const source of [xhr,xtls]){
  const p={id,protocol:'VLESS',link:source};const sealed=sealAccountProfile(k,binding,p);
  assert(!JSON.stringify(sealed).includes(uid));assert(!JSON.stringify(sealed).includes(key));const redacted=JSON.stringify(classifyVpnProfileBackendDraft(source));assert(!redacted.includes(key));assert(!redacted.includes(uid));assert(!redacted.includes(name));assert.deepEqual(openAccountProfile(k,binding,sealed),p);
  assert.throws(()=>openAccountProfile(k,{...binding,uid:'other-account'},sealed),/Защищённые данные/);assert.throws(()=>openAccountProfile(k,{...binding,revision:2},sealed),/Защищённые данные/);assert.throws(()=>sealAccountProfile(k,binding,{...p,link:source+'&mode=multi'}),/Защищённые данные/);
 }
 assert.throws(()=>sealAccountProfile(k,binding,{id,protocol:'VLESS',link:xtls+'&allowInsecure=true'}),/Защищённые данные/);
 }finally{k.fill(0);}
});
