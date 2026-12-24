import {test} from 'node:test';
import assert from 'node:assert/strict';
import {generateOfflineCoreConfig} from '../src/main/vpn/coreConfig';
import {CORE_ARCHIVES,WINDOWS_CORE_ENABLED} from '../src/main/vpn/coreProvenance';
import {DEFAULT_ROUTING,validateRouting,type VpnRouting} from '../src/shared/vpnPlan';
const id='11111111-2222-4333-8444-555555555555';
const vless='vless://'+id+'@vpn.example.com:443?security=tls&encryption=none&type=tcp';
const vmess=(v:unknown)=>'vmess://'+Buffer.from(JSON.stringify(v)).toString('base64');
const vm={v:2,add:'vpn.example.com',port:443,id,aid:0,net:'tcp',type:'none',tls:'tls'};
const key=Buffer.alloc(32,5).toString('base64url');
const reality='vless://'+id+'@vpn.example.com:443?security=reality&encryption=none&type=tcp&flow=xtls-rprx-vision&sni=front.example.com&fp=chrome&pbk='+key+'&sid=0123abcd';
const routes:VpnRouting={mode:'tun',defaultAction:'direct',rules:[{kind:'app',value:'Game.exe',action:'vpn'},{kind:'domain',value:'my.example.com',action:'direct'},{kind:'domain',value:'blocked.example.com',action:'block'}]};
test('config supports strict documented profile subset, no listeners/system proxy or logs, first-match rules',()=>{
  const examples=[vless,reality,vmess(vm),'trojan://synthetic-only@vpn.example.com:443?security=tls','ss://'+Buffer.from('aes-256-gcm:synthetic-only').toString('base64url')+'@vpn.example.com:443'];
  for(const link of examples){
    const c=JSON.parse(generateOfflineCoreConfig(link,routes));
    assert.deepEqual(c.inbounds,[]);assert.deepEqual(c.log,{disabled:true});
    assert.equal(c.route.final,'direct');
    assert.deepEqual(c.route.rules,[
      {process_name:['game.exe'],action:'route',outbound:'profile'},
      {domain_suffix:['my.example.com'],action:'route',outbound:'direct'},
      {domain_suffix:['blocked.example.com'],action:'reject'},
    ]);
    assert.equal(c.outbounds[1].server,'vpn.example.com');
    if(c.outbounds[1].tls)assert.equal(c.outbounds[1].tls.insecure,false);
    assert.equal(c.outbounds[1].domain_resolver,'local');
  }
  const real=JSON.parse(generateOfflineCoreConfig(reality,routes)).outbounds[1];
  assert.deepEqual(real.tls.reality,{enabled:true,public_key:key,short_id:'0123abcd'});
  assert.equal(real.flow,'xtls-rprx-vision');
});
test('unknown, insecure, external-file, plugin, malformed and ambiguous fields rejected with generic errors',()=>{
  const inputs=[
    'https://vpn.example.com/token',vless+'&allowInsecure=1',vless+'&security=reality',vless+'&config=/etc/passwd',vless+'&type=grpc',vless+'&fp=chrome',
    vless.replace('security=tls','security=none'),vless.replace('encryption=none','encryption=other'),vless.replace('vpn.example.com','127.0.0.1'),
    reality.replace('sid=0123abcd','sid=gg'),reality.replace('fp=chrome','fp=unknown'),reality.replace('pbk='+key,'pbk=short'),
    'trojan://private@vpn.example.com:443?security=none','trojan://private@vpn.example.com:443?plugin=other',
    'ss://aes-256-gcm:private@vpn.example.com:443?plugin=other',
    vmess({...vm,aid:1}),vmess({...vm,tls:'none'}),vmess({...vm,net:'ws'}),vmess({...vm,config:'secret'}),vmess({...vm,host:'example.com'}),vmess({...vm,sni:[]}),vmess({...vm,sni:0}),vmess({...vm,host:0}),
    'vmess://'+Buffer.from('{"v":2,"v":2,"add":"vpn.example.com","port":443,"id":"'+id+'","net":"tcp","tls":"tls"}').toString('base64')
  ];
  for(const input of inputs)assert.throws(()=>generateOfflineCoreConfig(input,DEFAULT_ROUTING),e=>e instanceof Error&&e.message==='Профиль или правила не поддерживаются проверенным ядром.');
  assert.throws(()=>generateOfflineCoreConfig(vless,{...routes,rules:[{kind:'app',value:'C:/evil.exe',action:'vpn'}]}),/не поддерживаются/);
  assert.equal(validateRouting({...routes,defaultAction:'block'}),null);
  assert(!WINDOWS_CORE_ENABLED);assert.match(CORE_ARCHIVES.windowsX64.executableSha256,/^[a-f0-9]{64}$/);assert.match(CORE_ARCHIVES.windowsArm64.executableSha256,/^[a-f0-9]{64}$/);assert.equal(CORE_ARCHIVES.windowsX64.peMachine,0x8664);assert.equal(CORE_ARCHIVES.windowsArm64.peMachine,0xaa64);
});
