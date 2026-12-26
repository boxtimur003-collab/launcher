import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {lstatSync,readFileSync,mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import path from 'node:path';
import os from 'node:os';
import {generateOfflineCoreConfig} from '../src/main/vpn/coreConfig';
import {CORE_ARCHIVES,WINDOWS_CORE_ENABLED} from '../src/main/vpn/coreProvenance';
import {DEFAULT_ROUTING} from '../src/shared/vpnPlan';
assert.equal(process.platform,'linux');assert.equal(process.arch,'x64');assert.equal(WINDOWS_CORE_ENABLED,false);
assert.equal(process.env.TIMOR_QA_SCHEMA_ONLY,'isolated-check-only');
const file=process.argv[2];assert(file&&path.isAbsolute(file));const st=lstatSync(file);assert(st.isFile()&&!st.isSymbolicLink()&&st.size>0&&st.size<128*1024*1024);
const bin=readFileSync(file);assert.equal(bin.subarray(0,4).toString('hex'),'7f454c46');assert.equal(bin[4],2);assert.equal(bin[5],1);assert.equal(bin.readUInt16LE(18),62);assert.equal(createHash('sha256').update(bin).digest('hex'),CORE_ARCHIVES.linuxX64.executableSha256);
const root=mkdtempSync(path.join(os.tmpdir(),'timor-schema-only-'));const id='11111111-2222-4333-8444-555555555555';const key=Buffer.alloc(32,5).toString('base64url');
const server={server:'vpn.example.com',server_port:443};const tls={enabled:true,server_name:'front.example.com',insecure:false};const reality={...tls,utls:{enabled:true,fingerprint:'chrome'},reality:{enabled:true,public_key:key,short_id:'0123abcd'}};
const vless={type:'vless',...server,uuid:id,tls:reality};const xray={protocol:'vless',settings:{vnext:[{address:server.server,port:443,users:[{id,encryption:'none'}]}]},streamSettings:{network:'raw',security:'reality',realitySettings:{serverName:tls.server_name,fingerprint:'chrome',publicKey:key,shortId:'0123abcd'}}};
const hy2={type:'hysteria2',...server,password:'synthetic-fixture-only',tls};
const xhy={protocol:'hysteria',settings:{version:2,address:server.server,port:443},streamSettings:{network:'hysteria',security:'tls',tlsSettings:{serverName:tls.server_name,allowInsecure:false},hysteriaSettings:{version:2,auth:'synthetic-fixture-only'}}};
const uri='vless://'+id+'@'+server.server+':443?security=reality&encryption=none&type=grpc&serviceName=fixture&sni='+tls.server_name+'&fp=chrome&pbk='+key+'&sid=0123abcd';
const cases:ReadonlyArray<readonly [string,unknown]>=[['vless-tcp-tls',{...vless,tls}],['vless-tcp-reality',vless],['vless-tcp-reality-vision',{...vless,flow:'xtls-rprx-vision'}],['vless-grpc-tls',{...vless,tls,transport:{type:'grpc',service_name:'fixture'}}],['vless-grpc-reality',uri],['xray-tcp-reality',xray],['xray-grpc-reality',{...xray,streamSettings:{...xray.streamSettings,network:'grpc',grpcSettings:{serviceName:'fixture',multiMode:false}}}],['hysteria-v1',{type:'hysteria',...server,auth_str:'synthetic-fixture-only',up_mbps:25,down_mbps:50,tls}],['hysteria-v2',hy2],['xray-hysteria-v2',xhy]];
try{
 for(const source of [uri.replace('type=grpc','type=xhttp'),uri.replace('type=grpc','type=splithttp'),JSON.stringify({...vless,transport:{type:'xhttp',path:'/fixture'}}),JSON.stringify({...xray,streamSettings:{...xray.streamSettings,network:'xhttp',xhttpSettings:{path:'/fixture'}}})])assert.throws(()=>generateOfflineCoreConfig(source,DEFAULT_ROUTING),{message:'XHTTP не поддерживается ядром sing-box 1.14.11.'});
 console.log('PASS 4 unsupported XHTTP/SplitHTTP profiles refused before invoking core');
 for(const [label,p] of cases){
  const config=generateOfflineCoreConfig(typeof p==='string'?p:JSON.stringify(p),DEFAULT_ROUTING);const parsed=JSON.parse(config);assert.deepEqual(parsed.inbounds,[]);assert.deepEqual(parsed.log,{disabled:true});assert.equal(parsed.outbounds.length,2);assert.equal(parsed.outbounds[1].server,server.server);
  const f=path.join(root,label+'.json');writeFileSync(f,config,{flag:'wx',mode:0o600});
  // The only permitted native argv is `check --config <synthetic file>`. No start, networking or privileged operations.
  const result=spawnSync(file,['check','--config',f],{cwd:root,env:{PATH:'/usr/bin:/bin',HOME:root,TMPDIR:root},encoding:'utf8',timeout:20000,maxBuffer:16384});
  if(result.status!==0||result.error||result.signal){console.error(`FAIL ${label}: schema check exit=${result.status} signal=${result.signal??'none'} error=${result.error?.code??'none'}`);console.error(String(result.stderr??'').slice(0,3000));throw Error('Official pinned core refused synthetic profile schema');}
  console.log('PASS schema check '+label);
 }
 console.log(`PASS ${cases.length}/${cases.length} pinned official sing-box schema checks; no connections, TUN, routing, provider or real account.`);
}finally{rmSync(root,{recursive:true,force:true});}
