import {test} from 'node:test';
import assert from 'node:assert/strict';
import {preflightTun,proveOwnedTun,ownedCleanupPlan,verifyTunRollback,buildTunQaConfig,proveBoundTransport,TEST_ADDRESS,TEST_PREFIX,type Snapshot,type Ownership} from '../scripts/vpn-tun-qa/policy';
const name='TimorVpnQa-abcdef12';
const baseline=():Snapshot=>({
  adapters:[{index:4,name:'Other',guid:'baseline'}],
  addresses:[{index:4,address:'192.0.2.1',prefixLength:24,family:'IPv4',store:'ActiveStore'}],
  routes:[{index:4,prefix:'0.0.0.0/0',family:'IPv4',nextHop:'192.0.2.254',metric:10,store:'ActiveStore'},{index:4,prefix:'192.0.2.0/24',family:'IPv4',nextHop:'0.0.0.0',metric:10,store:'ActiveStore'}],
  dns:[{index:4,family:'IPv4',servers:['192.0.2.53']}],proxyDigest:'baseline-proxy',winHttpDigest:'baseline-winhttp',
});
const owner:Ownership={name,index:7,guid:'new-test-adapter',createdAddress:TEST_ADDRESS};
function during(b:Snapshot):Snapshot{const copy=structuredClone(b);copy.adapters.push({name:owner.name,index:owner.index,guid:owner.guid});copy.addresses.push({index:7,address:TEST_ADDRESS,prefixLength:30,family:'IPv4',store:'ActiveStore'});copy.routes.push({index:7,prefix:TEST_PREFIX,family:'IPv4',nextHop:'0.0.0.0',metric:10,store:'ActiveStore'});copy.dns.push({index:7,family:'IPv4',servers:[]});return copy;}
test('TUN QA config has fixed synthetic prefix and only loopback override, no default routes/DNS/IPv6',()=>{
  const config=JSON.parse(buildTunQaConfig(name,49152));assert.equal(config.inbounds[0].auto_route,false);assert.equal(config.inbounds[0].strict_route,false);assert.equal(config.inbounds[0].dns_mode,'disabled');
  assert.deepEqual(config.inbounds[0].address,['198.18.0.1/30']);assert.equal(config.route.rules[0].override_address,'127.0.0.1');assert.deepEqual(config.route.rules[0].ip_cidr,['198.18.0.2/32']);assert.deepEqual(config.route.rules[1],{action:'reject'});
  assert.throws(()=>buildTunQaConfig('anything',49152));assert.throws(()=>buildTunQaConfig(name,0));
});
test('preflight rejects any overlapping non-default route, address or existing adapter',()=>{
  const b=baseline();preflightTun(b,name);
  for(const prefix of ['198.18.0.0/15','198.18.0.2/32','198.18.0.0/30']){
    const altered=structuredClone(b);altered.routes.push({index:4,prefix,family:'IPv4',nextHop:'0.0.0.0',metric:0,store:'ActiveStore'});assert.throws(()=>preflightTun(altered,name));
  }
  const bad=structuredClone(b);bad.addresses.push({index:4,address:'198.18.0.2',prefixLength:15,family:'IPv4',store:'ActiveStore'});assert.throws(()=>preflightTun(bad,name));
  assert.throws(()=>preflightTun({...b,adapters:[...b.adapters,{index:8,name,guid:'already'}]},name));
});
test('prove own adapter, exact cleanup and verify full rollback',()=>{
  const b=baseline(),d=during(b);
  assert.deepEqual(proveOwnedTun(b,d,name),owner);
  const clean=ownedCleanupPlan(b,d,owner);assert.deepEqual(clean.route,[d.routes.at(-1)]);assert.deepEqual(clean.address,[d.addresses.at(-1)]);
  verifyTunRollback(b,structuredClone(b));assert.throws(()=>verifyTunRollback(b,d));
});
test('fail closed on any foreign/default/persistent/IPv6/DNS/proxy change, adapter reuse, partial cleanup',()=>{
  const b=baseline();
  for(const row of [{index:7,prefix:'0.0.0.0/0',family:'IPv4',nextHop:'0.0.0.0',metric:0,store:'ActiveStore'},{index:7,prefix:'::/0',family:'IPv6',nextHop:'::',metric:0,store:'ActiveStore'},{index:7,prefix:TEST_PREFIX,family:'IPv4',nextHop:'0.0.0.0',metric:0,store:'PersistentStore'},{index:8,prefix:'203.0.113.0/24',family:'IPv4',nextHop:'0.0.0.0',metric:0,store:'ActiveStore'}] as Snapshot['routes']){
    const d=during(b);d.routes.push(row);assert.throws(()=>ownedCleanupPlan(b,d,owner));
  }
  const changed=during(b);changed.dns[0].servers=['192.0.2.54'];assert.throws(()=>ownedCleanupPlan(b,changed,owner));
  const ownDns=during(b);ownDns.dns.at(-1)!.servers=['192.0.2.54'];assert.throws(()=>ownedCleanupPlan(b,ownDns,owner));
  assert.throws(()=>ownedCleanupPlan(b,{...during(b),proxyDigest:'changed'},owner));
  const reuse=during(b);reuse.adapters[1].guid='foreign-reused';assert.throws(()=>ownedCleanupPlan(b,reuse,owner));
  const incomplete=during(b);incomplete.addresses.pop();assert.throws(()=>proveOwnedTun(b,incomplete,name));
  const partial=structuredClone(b);partial.routes.pop();assert.throws(()=>verifyTunRollback(b,partial));
});

test('bound synthetic TCP proof rejects default fallback, wrong source/interface and vanished route',()=>{
  const b=baseline(),d=during(b);
  const proof={interfaceIndex:7,source:TEST_ADDRESS,destination:'198.18.0.2',routeInterfaceIndex:7,routePrefix:TEST_PREFIX,routeNextHop:'0.0.0.0',selectedSource:TEST_ADDRESS};
  proveBoundTransport(b,d,owner,proof);
  for(const bad of [
    {...proof,interfaceIndex:4},{...proof,source:'192.0.2.1'},{...proof,destination:'192.0.2.2'},
    {...proof,routeInterfaceIndex:4},{...proof,routePrefix:'0.0.0.0/0'},{...proof,routeNextHop:'192.0.2.254'},{...proof,selectedSource:'192.0.2.1'},
  ])assert.throws(()=>proveBoundTransport(b,d,owner,bad));
  const missing=during(b);missing.routes.pop();assert.throws(()=>proveBoundTransport(b,missing,owner,proof));
});

test('native lab source cannot launch core before watchdog proof and privileged job stays inactive',async()=>{
  const {readFile}=await import('node:fs/promises');
  const run=await readFile('scripts/vpn-tun-qa/Run.ps1','utf8'),watch=await readFile('scripts/vpn-tun-qa/Watchdog.ps1','utf8'),helper=await readFile('scripts/vpn-tun-qa/JobSupervisor.cs','utf8'),workflow=await readFile('.github/workflows/vpn-tun-proof-qa.yml','utf8');
  assert(run.indexOf('watchdog-ready')<run.indexOf('$helper=Start-Fixed'));
  assert(run.indexOf("$journal.phase='helper-recorded';Write-QAJournal")<run.indexOf('watchdog-armed'));
  assert(run.indexOf('watchdog-armed')<run.indexOf('$launch.Set()'));
  assert(helper.indexOf('launch.WaitOne')<helper.indexOf('return Run(args[0]'));
  assert(helper.includes('File.ReadAllText(marker)==expected'));
  assert(helper.includes('RUNNER_ENVIRONMENT')&&helper.includes('GITHUB_RUN_ID'));
  assert(watch.includes('Assert-QAFrozenJournal')&&watch.includes("before=$baseline;current=(Get-QASnapshot)"));
  assert(watch.indexOf("before=$baseline;current=(Get-QASnapshot)",watch.indexOf("$j.phase -ceq 'complete'"))<watch.indexOf("Write-QAMarker $result ('PASS|"));
  assert(run.includes('HostToNetworkOrder')&&run.includes('GetSocketOption')&&run.includes('Find-NetRoute')&&run.includes('sock.Bind')&&!run.includes('GetStringAsync'));
  assert(workflow.includes('if: ${{ false }}'));
});
