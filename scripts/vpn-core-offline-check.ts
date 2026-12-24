/** Explicit isolated Linux validation only. Fixed paths/args, synthetic profiles; never run actual core. */
import {generateKeyPairSync} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import assert from 'node:assert/strict';
import {DIRECTORY as directory,EXECUTABLE as executable,verifyPinnedLab} from './vpn-core-qa-pin';
import {generateOfflineCoreConfig} from '../src/main/vpn/coreConfig';
import type {VpnRouting} from '../src/shared/vpnPlan';
function check(config:string):boolean{
  assert(config.length<=32768);
  // Only run the dedicated official check subcommand; no real inbound, run or networking.
  const child=spawnSync(executable,['check','-c','stdin'],{cwd:directory,env:{PATH:'/usr/bin:/bin',HOME:directory},input:config,stdio:['pipe','ignore','ignore'],timeout:10000,killSignal:'SIGKILL',shell:false});
  return child.status===0&&!child.error;
}
function main():void {
  verifyPinnedLab();
  const id='11111111-2222-4333-8444-555555555555';
  // Test public X25519 key from a fresh synthetic pair, not any user's connection/profile.
  const key=generateKeyPairSync('x25519').publicKey.export({format:'der',type:'spki'}).subarray(-32).toString('base64url');
  const testProfiles=[
    ['VLESS TLS','vless://'+id+'@vpn.example.com:443?security=tls&encryption=none&type=tcp'],
    ['VLESS REALITY','vless://'+id+'@vpn.example.com:443?security=reality&encryption=none&type=tcp&flow=xtls-rprx-vision&sni=front.example.com&fp=chrome&pbk='+key+'&sid=0123abcd'],
    ['VMess TLS','vmess://'+Buffer.from(JSON.stringify({v:'2',add:'vpn.example.com',port:'443',id,aid:'0',scy:'auto',net:'tcp',type:'none',tls:'tls'})).toString('base64')],
    ['Trojan TLS','trojan://synthetic-only@vpn.example.com:443?security=tls'],
    ['Shadowsocks','ss://'+Buffer.from('aes-256-gcm:synthetic-only').toString('base64url')+'@vpn.example.com:443'],
  ];
  const routes:VpnRouting={mode:'tun',defaultAction:'direct',rules:[
    {kind:'app',value:'game.exe',action:'vpn'},
    {kind:'domain',value:'game.example.com',action:'direct'},
    {kind:'domain',value:'blocked.example.com',action:'block'},
  ]};
  for(const [label,link] of testProfiles){
    const config=generateOfflineCoreConfig(link,routes);
    assert(check(config),'Official offline check failed: '+label);
    console.log('PASS official check: '+label);
  }
  console.log('PASS pinned archive/executable digests and 5 offline config checks; no network or listeners.');
}
try{main();}catch{console.error('Offline validation failed. No core connection attempted.');process.exitCode=1;}
