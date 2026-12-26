import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { inspectVpnLink } from '../src/shared/vpnPreview';
const id='11111111-2222-4333-8444-555555555555';
const vmess=(obj:unknown)=>'vmess://'+Buffer.from(JSON.stringify(obj)).toString('base64');
test('recognizes documented URI shapes, returns only fixed protocol labels',()=>{
  const examples=[
    ['https://vpn.example.com/token?secret=private#fragment',false],
    ['https://vpn.example.com/token?secret=private','Подписка'],
    ['vless://'+id+'@vpn.example.com:443?security=tls#private','VLESS'],
    [vmess({add:'vpn.example.com',port:'443',id,ps:'private'}),'VMess'],
    ['trojan://private%40token@vpn.example.com:443','Trojan'],
    ['ss://'+Buffer.from('aes-256-gcm:private').toString('base64url')+'@vpn.example.com:443','Shadowsocks'],
    ['ss://aes-128-gcm:private@vpn.example.com:443','Shadowsocks'],
  ] as const;
  for (const [raw,expected] of examples) assert.deepEqual(inspectVpnLink(raw), expected?{ok:true,protocol:expected}:{ok:false});
});
test('rejects local addresses and ambiguous URL schemes without looking them up',()=>{
  for (const raw of ['http://vpn.example.com','file:///etc/hosts','javascript:alert(1)','https://user:pass@vpn.example.com','https://127.0.0.1','https://2130706433','https://0177.0.0.1','https://0x7f000001','https://[::1]','https://[::ffff:127.0.0.1]','https://a.internal','https://localhost','https://a.local','https://vpn.example.com:0','https://vpn.example.com:65536','https://vpn.example.com/%0a','https://vpn.example.com/%xx','https://vpn.example.com/\\bad', 'https://vpn.example.com@localhost','vless://'+id+'@192.168.1.1:443','vless://'+id+'@169.254.169.254:443', vmess({add:'127.0.0.1',port:443,id}), 'trojan://private@localhost:443','ss://aes-256-gcm:password@192.168.1.1:443']) assert.deepEqual(inspectVpnLink(raw),{ok:false});
});
test('bounded and malformed inputs fail closed, no credential is returned',()=>{
  for(const raw of ['https://vpn.example.com/'+ 'x'.repeat(8192),'vmess://broken','vmess://'+Buffer.from('null').toString('base64'), vmess({add:'vpn.example.com',port:[443],id}), 'vless://wrong@vpn.example.com:443','trojan://@vpn.example.com:443','ss://unknown:private@vpn.example.com:443','ss://aes-256-gcm:private@vpn.example.com:443?plugin=other','vless://'+id+'@vpn.example.com:0','trojan://secret%00@vpn.example.com:443']) assert.deepEqual(inspectVpnLink(raw),{ok:false});
});
test('preview has no direct networking, generic IPC, or raw-data storage dependencies',()=>{
  const files=['src/shared/vpnPreview.ts','src/renderer/pages/VpnPreview.tsx'].map(p=>readFileSync(p,'utf8'));
  for(const content of files) assert.doesNotMatch(content,/\b(fetch|XMLHttpRequest|WebSocket|localStorage|sessionStorage|indexedDB|ipcRenderer|openExternal|console)\b/);
  assert.match(files[1],/field\.value\s*=\s*''/);
  assert.match(files[1],/api\.add\(link\)/);
  assert.match(files[1],/available:false,state:'unavailable'/);
  assert.match(files[1],/disabled=\{!runtime\.available\|\|busy/);
  assert.match(files[1],/!runtime\.available\?'Подключение пока недоступно'/);
});
