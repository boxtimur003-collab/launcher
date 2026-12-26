import {test} from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync,sign,createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import path from 'node:path';
import {VPN_ACCOUNT_AUTHORIZATION_ENABLED,createProductionVpnAuthorization,VpnAccountAuthorizationDraft,nativeVpnAttestBytes,type NativeVpnIdentity,type NativeVpnAttestCommand,type VpnAuthorizationDraftPorts} from '../src/main/vpn/accountAuthorizationDraft';
import {vpnDeviceId} from '../src/main/vpn/accountAttestationDraft';

type Data=Record<string,unknown>;
type Ref={path:string};
type Reply=Record<string,unknown>;
const requireFixture=createRequire(path.resolve('package.json'));
const server=requireFixture('./functions/vpn-account-sync-draft.cjs') as {
  VPN_ACCOUNT_SYNC_SERVER_ENABLED:boolean;
  createVpnSyncDraft(ports:unknown):{handle(req:unknown):Promise<Reply>};
  commandBytes(p:{uid:string;authTime:number},x:unknown,w:unknown):Buffer;
};
const pair=()=>generateKeyPairSync('ec',{namedCurve:'prime256v1'});
const ownSign=(key:ReturnType<typeof pair>['privateKey'],bytes:Buffer)=>sign('sha256',bytes,{key,dsaEncoding:'ieee-p1363'});

/** Synthetic in-memory storage and auth adapters, but the actual server
 * command/authority/attestation core is unchanged. No Firebase SDK or sockets. */
function fixture(){
  const native=pair(),service=pair(),foreign=pair(),deviceKeyId=vpnDeviceId(native.publicKey),generation='1'.repeat(32);
  let wall=1_800_000_000_000,mono=500,stopOk=true,stops=0,revoked=false,denyAuth=false,gateOn=false,deleted=false,corruptProof=false,swapAfterServer=false,dropResponse=false;
  const uid='fixture-user',authTime=Math.floor(wall/1000)-1,authEpoch='2'.repeat(32);
  let current:NativeVpnIdentity|null=Object.freeze({uid,authTime,authEpoch});
  let pendingRead:(()=>Promise<void>)|null=null,pendingExchange:(()=>Promise<void>)|null=null;
  const root='vpnSyncAccounts/'+uid,dr=root+'/devices/'+deviceKeyId,authority=root+'/authority/current',policy=root+'/authority/policy',control='vpnSyncAuthorityControl/current';
  const permissions={v:1,subjectUid:uid,revision:1,generation:'3'.repeat(32),updatedAt:wall,allowed:{voice:true,camera:true,screen:true,vpn:true}};
  const records=new Map<string,Data>([
    ['gate/main',{on:false}],[control,{v:1,revision:1,generation:'4'.repeat(32),phase:'ready',updatedAt:wall}],
    [root,{uid,enabled:true,keyId:'5'.repeat(32),generation,profileCount:0,activeProfileCount:0,authorityRevision:1,authorityGeneration:'6'.repeat(32)}],
    [authority,{v:1,uid,revision:1,generation:'6'.repeat(32),gateRevision:1,gateGeneration:'4'.repeat(32),gateOpen:true,vpnAllowed:true,capabilityRevision:permissions.revision,capabilityGeneration:permissions.generation,capabilityUpdatedAt:permissions.updatedAt}],
    [policy,structuredClone(permissions)],
    [dr,{uid,confirmed:true,revoked:false,generation,sequence:0,publicKey:native.publicKey.export({format:'jwk'}),session:null,expiresAt:0}],
  ]);
  let reserved=0,sends=0,signs=0,revocationChecks=0;
  let received:NativeVpnAttestCommand|null=null;
  let signatureTamper:((result:Reply)=>Reply)|null=null;
  const firestore={
    doc:(p:string)=>({path:p}),
    runTransaction:async(fn:(tx:{get(r:Ref):Promise<unknown>;update(r:Ref,v:Data):void})=>Promise<unknown>)=>{
      const changes:Array<[string,Data]>=[];
      const tx={
        get:async(r:Ref)=>({exists:records.has(r.path),data:()=>structuredClone(records.get(r.path))}),
        update:(r:Ref,v:Data)=>changes.push([r.path,structuredClone(v)]),
      };
      const out=await fn(tx);
      for(const [p,v] of changes)records.set(p,{...records.get(p),...v});
      return out;
    }
  };
  const auth={verifyIdToken:async(token:string,checkRevocation:boolean)=>{
    assert.equal(token,'synthetic.fixture.token');assert.equal(checkRevocation,true);revocationChecks++;
    if(revoked||denyAuth||!current)throw Error('synthetic auth denied');
    return {uid:current.uid,email_verified:true,auth_time:current.authTime,exp:Math.floor(wall/1000)+60};
  }};
  const rtdb={ref:(p:string)=>({get:async()=>({val:()=>p==='gate/on'?gateOn:p==='userCapabilities/'+uid?structuredClone(permissions):p==='deletedAccounts/'+uid&&deleted?true:null})})};
  const svc=server.createVpnSyncDraft({auth,rtdb,firestore,clock:()=>wall,signAttestation:async(bytes:Buffer)=>ownSign(service.privateKey,bytes).toString('base64url')});
  const ports:VpnAuthorizationDraftPorts={
    readIdentity:async()=>{if(pendingRead){const pause=pendingRead;pendingRead=null;await pause();}return current;},
    reserveSequence:async()=>++reserved,
    signAttestationCommand:async(bytes)=>{signs++;return ownSign(corruptProof?foreign.privateKey:native.privateKey,bytes);},
    exchangeAttestation:async(command)=>{
      sends++;received=command;
      assert(current);
      assert.deepEqual(nativeVpnAttestBytes(current,command),server.commandBytes(current,command,[]));
      assert.equal(createHash('sha256').update(native.publicKey.export({type:'spki',format:'der'})).digest('hex'),command.deviceKeyId);
      const result=await svc.handle({auth:{uid:current.uid},rawRequest:{headers:{authorization:'Bearer synthetic.fixture.token'}},data:command});
      if(pendingExchange){const pause=pendingExchange;pendingExchange=null;await pause();}
      if(swapAfterServer)current={...current,authEpoch:'7'.repeat(32)};
      if(dropResponse)throw Error('lost response with committed sequence');
      return signatureTamper?signatureTamper(result):result;
    },
    stopAndForget:()=>{stops++;return stopOk;}
  };
  const seam=new VpnAccountAuthorizationDraft(ports,native.publicKey,service.publicKey.export({type:'spki',format:'pem'}).toString(),vpnDeviceId(service.publicKey),generation,()=>wall,()=>mono);
  return {seam,records,dr,root,authority,policy,control,permissions,uid,authTime,ports,
    measure:()=>({reserved,sends,signs,revocationChecks,stops,received}),
    setIdentity:(x:NativeVpnIdentity|null)=>{current=x;},
    alter:(opts:{stopOk?:boolean;revoked?:boolean;denyAuth?:boolean;gateOn?:boolean;deleted?:boolean;corruptProof?:boolean;swapAfterServer?:boolean;dropResponse?:boolean;advanceWall?:number;advanceMono?:number;pendingRead?:()=>Promise<void>;pendingExchange?:()=>Promise<void>;tamper?:(v:Reply)=>Reply})=>{
      if(opts.stopOk!==undefined)stopOk=opts.stopOk;if(opts.revoked!==undefined)revoked=opts.revoked;if(opts.denyAuth!==undefined)denyAuth=opts.denyAuth;
      if(opts.gateOn!==undefined)gateOn=opts.gateOn;if(opts.deleted!==undefined)deleted=opts.deleted;if(opts.corruptProof!==undefined)corruptProof=opts.corruptProof;
      if(opts.swapAfterServer!==undefined)swapAfterServer=opts.swapAfterServer;if(opts.dropResponse!==undefined)dropResponse=opts.dropResponse;
      wall+=opts.advanceWall??0;mono+=opts.advanceMono??0;
      if(opts.pendingRead)pendingRead=opts.pendingRead;if(opts.pendingExchange)pendingExchange=opts.pendingExchange;if(opts.tamper)signatureTamper=opts.tamper;
    }
  };
}

test('disabled production; enrolled native proof through server authority creates an own lease, not a renderer claim',async()=>{
  assert.equal(VPN_ACCOUNT_AUTHORIZATION_ENABLED,false);assert.equal(server.VPN_ACCOUNT_SYNC_SERVER_ENABLED,false);assert.throws(createProductionVpnAuthorization);
  const f=fixture(),lease=await f.seam.authorize();
  assert.equal(lease.uid,f.uid);assert.equal(lease.authTime,f.authTime);assert(f.seam.current(lease));assert(!f.seam.current({...lease}));
  assert.equal(f.records.get(f.dr)?.sequence,1);assert.equal(f.records.get(f.dr)?.session,lease.session);assert(f.measure().revocationChecks>=3);
  const next=await f.seam.authorize();assert.equal(next.session,lease.session);assert.notEqual(next,lease);assert(!f.seam.current(lease));assert(f.seam.current(next));assert.equal(f.records.get(f.dr)?.sequence,2);
  assert.equal(f.measure().sends,2);f.seam.revoke();assert(!f.seam.current(next));assert.equal(f.measure().stops,1);
});

test('server denied Firebase revocation, per-account entitlement, gate inconsistency or global authority cannot issue a usable lease',async()=>{
  for(const deny of [
    (f:ReturnType<typeof fixture>)=>f.alter({revoked:true}),
    (f:ReturnType<typeof fixture>)=>{f.permissions.allowed.vpn=false;},
    (f:ReturnType<typeof fixture>)=>{f.records.get(f.authority)!.vpnAllowed=false;},
    (f:ReturnType<typeof fixture>)=>{f.records.get(f.control)!.phase='denied';},
    (f:ReturnType<typeof fixture>)=>f.alter({gateOn:true}),
    (f:ReturnType<typeof fixture>)=>f.alter({deleted:true}),
    (f:ReturnType<typeof fixture>)=>{f.records.get(f.dr)!.revoked=true;},
  ]){
    const f=fixture();const initial=await f.seam.authorize();deny(f);
    await assert.rejects(f.seam.authorize(),/VPN account authorization unavailable/);
    assert(!f.seam.current(initial));assert(f.measure().stops>=1);assert(f.seam.blocked());
    const before=f.measure().sends;await assert.rejects(f.seam.authorize());assert.equal(f.measure().sends,before);
  }
});

test('wrong native signer never hits server; corrupted or mismatched service receipt cannot open lease',async()=>{
  const f=fixture();f.alter({corruptProof:true});await assert.rejects(f.seam.authorize());assert.equal(f.measure().sends,0);assert(f.seam.blocked());
  const g=fixture();g.alter({tamper:r=>({...r,signature:'a'.repeat(86)})});await assert.rejects(g.seam.authorize());assert(g.seam.blocked());
  const h=fixture();h.alter({tamper:r=>({...r,body:{...r.body as Data,uid:'foreign'}})});await assert.rejects(h.seam.authorize());assert(h.seam.blocked());
});

test('auth lifecycle switch both before and after the authoritative exchange fails closed',async()=>{
  const f=fixture();const first=await f.seam.authorize();
  f.setIdentity({uid:'foreign-fixture',authTime:f.authTime,authEpoch:'9'.repeat(32)});
  const sends=f.measure().sends;
  await assert.rejects(f.seam.authorize());assert(!f.seam.current(first));assert.equal(f.measure().sends,sends);
  const g=fixture();g.alter({swapAfterServer:true});await assert.rejects(g.seam.authorize());assert(g.seam.blocked());assert.equal(g.records.get(g.dr)?.sequence,1);
});

test('logout before challenge prevents native command; logout during committed reply instantly revokes and never publishes late result',async()=>{
  const f=fixture();let unblock!:()=>void;
  f.alter({pendingRead:()=>new Promise<void>(resolve=>{unblock=resolve;})});
  const first=f.seam.authorize();f.seam.revoke();unblock();await assert.rejects(first);assert.equal(f.measure().reserved,0);assert.equal(f.measure().sends,0);
  const g=fixture(),lease=await g.seam.authorize();let arrived!:()=>void,release!:()=>void;
  const arrival=new Promise<void>(resolve=>{arrived=resolve;});
  g.alter({pendingExchange:()=>{arrived();return new Promise<void>(resolve=>{release=resolve;});}});
  const pending=g.seam.authorize();await arrival;
  assert(!g.seam.current(lease));g.seam.revoke();assert(g.seam.blocked());assert.equal(g.measure().stops,1);
  release();await assert.rejects(pending);assert(!g.seam.current(lease));assert.equal(g.records.get(g.dr)?.sequence,2);
});

test('signed expiry measured on monotonic clock, even with wall clock rollback; failed stop locks permanently',async()=>{
  const f=fixture(),lease=await f.seam.authorize();f.alter({advanceMono:30_001,advanceWall:-60_000,stopOk:false});
  assert(!f.seam.current(lease));assert.equal(f.measure().stops,1);assert(f.seam.blocked());await assert.rejects(f.seam.authorize());
});

test('lost committed response leaves uncertain device sequence; never guess or silently retry',async()=>{
  const f=fixture();f.alter({dropResponse:true});await assert.rejects(f.seam.authorize());
  assert.equal(f.records.get(f.dr)?.sequence,1);assert.equal(f.measure().reserved,1);assert(f.seam.blocked());
  f.alter({dropResponse:false});await assert.rejects(f.seam.authorize());assert.equal(f.measure().sends,1);assert.equal(f.measure().reserved,1);
});

test('a concurrent authorize cannot reserve another command; failed local stop remains terminal',async()=>{
  const f=fixture();let release!:()=>void;
  f.alter({pendingRead:()=>new Promise<void>(resolve=>{release=resolve;})});
  const pending=f.seam.authorize();await assert.rejects(f.seam.authorize());release();const lease=await pending;
  assert(f.seam.current(lease));assert.equal(f.measure().reserved,1);f.alter({stopOk:false});f.seam.revoke();assert(f.seam.blocked());assert(!f.seam.current(lease));
});

test('unverified accessor-based identity is never read, reserved or signed',async()=>{
  const f=fixture();let reads=0;
  const raw={authTime:f.authTime,authEpoch:'2'.repeat(32)};
  Object.defineProperty(raw,'uid',{enumerable:true,get(){reads++;return f.uid;}});
  f.setIdentity(raw as NativeVpnIdentity);
  await assert.rejects(f.seam.authorize());assert.equal(reads,0);assert.equal(f.measure().reserved,0);assert.equal(f.measure().signs,0);
});

test('expired authorization deadline after server commit never publishes its signed receipt',async()=>{
  const f=fixture();f.alter({pendingExchange:async()=>{f.alter({advanceMono:5001});}});
  await assert.rejects(f.seam.authorize());assert.equal(f.records.get(f.dr)?.sequence,1);assert(f.seam.blocked());assert.equal(f.measure().stops,1);
});

/** ACTUAL loopback-only transport proof, deliberately not a generic proxy or
 * the real sing-box/native provider. An exact lease object gates every request
 * to one fixed synthetic target; no URI, target address, system setting, or
 * credential escapes this fixture. A native stop contract cannot be proven
 * by destroying JS sockets, so the real production port remains unavailable. */
import * as http from 'node:http';
import type {Socket} from 'node:net';
import {randomBytes,timingSafeEqual} from 'node:crypto';
import type {VpnAuthorizationLease} from '../src/main/vpn/accountAuthorizationDraft';

const listenLocal=(s:http.Server)=>new Promise<number>((resolve,reject)=>{
  s.once('error',reject);s.listen(0,'127.0.0.1',()=>{s.removeListener('error',reject);const a=s.address();assert(a&&typeof a!=='string');assert.equal(a.address,'127.0.0.1');resolve(a.port);});
});
const closeLocal=(s:http.Server)=>new Promise<void>(resolve=>s.close(()=>resolve()));
const bounded=<T>(p:Promise<T>,ms=2000)=>new Promise<T>((resolve,reject)=>{
  const t=setTimeout(()=>reject(Error('loopback fixture timeout')),ms);p.then(v=>{clearTimeout(t);resolve(v);},e=>{clearTimeout(t);reject(e);});
});
function requestFixture(port:number,token?:string,pathname='/fixture'):Promise<{status:number;body:string}>{
  return new Promise((resolve,reject)=>{
    const req=http.request({hostname:'127.0.0.1',port,path:pathname,method:'GET',agent:false,headers:token?{authorization:'Bearer '+token}:{}},res=>{
      let body='';res.setEncoding('utf8');res.on('data',v=>body+=v);res.on('error',reject);res.on('aborted',()=>reject(Error('fixture response revoked')));res.once('end',()=>resolve({status:res.statusCode!,body}));
    });
    req.setTimeout(1500,()=>req.destroy(Error('fixture request timed out')));req.on('error',reject);req.end();
  });
}

async function actualFixture(f:ReturnType<typeof fixture>){
  let hits=0,held=false,releaseTarget!:()=>void,arrival!:()=>void;
  let arrived=new Promise<void>(resolve=>{arrival=resolve;});
  let targetGate=new Promise<void>(resolve=>{releaseTarget=resolve;});
  const target=http.createServer(async(req,res)=>{
    assert.equal(req.method,'GET');assert.equal(req.url,'/fixed-synthetic-target');hits++;
    if(held){arrival();await targetGate;}
    if(!res.destroyed){res.writeHead(200,{'content-type':'text/plain'});res.end('synthetic-loopback-payload');}
  });
  const targets=new Set<Socket>();target.on('connection',s=>{targets.add(s);s.on('close',()=>targets.delete(s));});
  const targetPort=await listenLocal(target);
  let live:VpnAuthorizationLease|null=null,secret:Buffer|null=null,revoked=false;
  const clients=new Set<Socket>(),outbound=new Set<http.ClientRequest>();
  let stopCalled=0,closeConfirmed=false;
  let closed!:()=>void;const closure=new Promise<void>(resolve=>{closed=resolve;});
  const allowed=(req:http.IncomingMessage)=>{
    const h=req.headers.authorization;
    if(revoked||!live||!secret||!f.seam.current(live)||typeof h!=='string'||!h.startsWith('Bearer '))return false;
    const candidate=Buffer.from(h.slice(7),'utf8');return candidate.length===secret.length&&timingSafeEqual(candidate,secret);
  };
  const proxy=http.createServer((req,res)=>{
    if(req.url!=='/fixture'||req.method!=='GET'||!allowed(req)){res.writeHead(403);res.end('denied');return;}
    const out=http.request({hostname:'127.0.0.1',port:targetPort,path:'/fixed-synthetic-target',method:'GET',agent:false},incoming=>{
      if(!allowed(req)||res.destroyed){incoming.destroy();out.destroy();return;}
      res.writeHead(200,{'content-type':'text/plain'});
      // Admission is rechecked before delivery. No arbitrary request forwarding.
      incoming.on('data',chunk=>{if(allowed(req)&&!res.destroyed)res.write(chunk);else{incoming.destroy();res.destroy();}});
      incoming.on('end',()=>{if(allowed(req)&&!res.destroyed)res.end();else res.destroy();});
      incoming.on('error',()=>res.destroy());
    });
    outbound.add(out);out.once('close',()=>outbound.delete(out));out.on('error',()=>res.destroy());out.end();
  });
  proxy.on('connection',s=>{clients.add(s);s.on('close',()=>clients.delete(s));if(revoked)s.destroy();});
  const port=await listenLocal(proxy);
  const oldStop=f.ports.stopAndForget;
  // This is a conservative in-process test stop. Disable admission and erase
  // token reference synchronously; do not falsely assert native process exit.
  // Return false until listener close callback: current draft correctly stays
  // terminally blocked even after eventual cleanup, rather than inventing proof.
  f.ports.stopAndForget=()=>{
    stopCalled++;oldStop();revoked=true;live=null;secret?.fill(0);secret=null;
    for(const o of outbound)o.destroy();for(const s of clients)s.destroy();
    proxy.close(()=>{closeConfirmed=true;closed();});
    assert.equal(proxy.listening,false);
    assert([...clients].every(s=>s.destroyed));assert([...outbound].every(o=>o.destroyed));
    return false;
  };
  const activate=async()=>{
    assert(!revoked);const lease=await f.seam.authorize();assert(f.seam.current(lease));live=lease;
    secret=Buffer.from(randomBytes(24).toString('hex'),'utf8');return {lease,token:secret.toString('utf8')};
  };
  return {activate,port,getHits:()=>hits,getStop:()=>({stopCalled,revoked,live:live!==null,secret:secret!==null,closeConfirmed,listener:proxy.listening}),heldRequest:()=>{held=true;return {arrived,releaseTarget};},waitClosed:()=>bounded(closure),
    async dispose(){
      releaseTarget();for(const s of targets)s.destroy();for(const o of outbound)o.destroy();for(const s of clients)s.destroy();
      if(proxy.listening)await closeLocal(proxy);if(target.listening)await closeLocal(target);
    }
  };
}

test('actual signed synthetic account permits fixed loopback transport only; logout synchronously invalidates admission and aborts in-flight transport before auth swap',async()=>{
  const f=fixture(),t=await actualFixture(f);
  try{
    assert.equal((await requestFixture(t.port)).status,403);assert.equal(t.getHits(),0);
    const {lease,token}=await t.activate();
    assert.equal((await requestFixture(t.port,'foreign-synthetic-token')).status,403);
    assert.equal((await requestFixture(t.port,token,'/other-destination')).status,403);assert.equal(t.getHits(),0);
    assert.deepEqual(await requestFixture(t.port,token),{status:200,body:'synthetic-loopback-payload'});assert.equal(t.getHits(),1);
    const waiting=t.heldRequest(),pending=requestFixture(t.port,token);const outcome=pending.then(()=>false,()=>true);
    await bounded(waiting.arrived);assert.equal(t.getHits(),2);
    // Precisely the order required by pre-auth logout: revoke synchronously,
    // check current state immediately, only then change synthetic identity.
    f.seam.revoke();assert(!f.seam.current(lease));assert(f.seam.blocked());
    const immediate=t.getStop();assert.equal(immediate.stopCalled,1);assert(immediate.revoked);assert(!immediate.live);assert(!immediate.secret);assert(!immediate.listener);
    f.setIdentity(null);waiting.releaseTarget();assert(await bounded(outcome));
    await t.waitClosed();assert(t.getStop().closeConfirmed);
    await assert.rejects(requestFixture(t.port,token));assert.equal(t.getHits(),2);
    await assert.rejects(f.seam.authorize());
  }finally{await t.dispose();}
});

test('server entitlement revocation is enforced on observed refresh: stale local lease cannot transport after server refusal, no false instantaneous remote push claim',async()=>{
  const f=fixture(),t=await actualFixture(f);
  try{
    const {lease,token}=await t.activate();assert.equal((await requestFixture(t.port,token)).status,200);
    // A remote store mutation alone is not a trusted push; the next fresh
    // authoritative exchange makes it known. Expiry is independently bounded.
    f.permissions.allowed.vpn=false;await assert.rejects(f.seam.authorize());
    assert(!f.seam.current(lease));assert(f.seam.blocked());
    const state=t.getStop();assert(state.revoked&&!state.live&&!state.secret&&!state.listener);
    await t.waitClosed();await assert.rejects(requestFixture(t.port,token));assert.equal(t.getHits(),1);
  }finally{await t.dispose();}
});

import {ACCOUNT_VPN_SYNC_ENABLED,generateAccountVpnKey,sealAccountProfile,openAccountProfile} from '../src/main/vpn/accountVaultCryptoDraft';
test('exact signed principal binds encrypted synthetic profile; cross-account decrypt refused; local key and transport revoked together',async()=>{
  assert.equal(ACCOUNT_VPN_SYNC_ENABLED,false);
  const f=fixture(),t=await actualFixture(f),key=generateAccountVpnKey();
  try{
    const old=f.ports.stopAndForget;
    f.ports.stopAndForget=()=>{key.fill(0);return old();};
    const {lease,token}=await t.activate();
    const profileId='a'.repeat(32),keyId='b'.repeat(32);
    const binding={uid:lease.uid,keyId,profileId,revision:1};
    const profile={id:profileId,protocol:'Подписка' as const,link:'https://example.com/synthetic-never-fetched'};
    const encrypted=sealAccountProfile(key,binding,profile);
    assert(!JSON.stringify(encrypted).includes(profile.link));
    assert.deepEqual(openAccountProfile(key,binding,encrypted),profile);
    assert.throws(()=>openAccountProfile(key,{...binding,uid:'other-synthetic-user'},encrypted));
    // The local loopback proof is deliberately distinct from the profile URI;
    // no subscription retrieval, provider traffic, link consumption or DNS.
    assert.equal((await requestFixture(t.port,token)).status,200);
    f.seam.revoke();assert(!f.seam.current(lease));assert(key.every(b=>b===0));
    assert.throws(()=>openAccountProfile(key,binding,encrypted));
    await t.waitClosed();await assert.rejects(requestFixture(t.port,token));
  }finally{key.fill(0);await t.dispose();}
});

/** Actual official core process fixture for an authorized, non-elevated disposable
 * Windows hosted runner ONLY. Not the installed native provider or Job proof.
 * No general proxy API, external destination, DNS, TUN, system proxy, or user profile.
 * The direct child exit and its local listener are independently verified. */
import * as fs from 'node:fs';
import {spawn,execFileSync,type ChildProcessWithoutNullStreams} from 'node:child_process';
import {CORE_ARCHIVES,WINDOWS_CORE_ENABLED} from '../src/main/vpn/coreProvenance';
import {createServer as createTcpServer,createConnection} from 'node:net';

const shaBytes=(b:Buffer)=>createHash('sha256').update(b).digest('hex');
const pause=(ms:number)=>new Promise<void>(r=>setTimeout(r,ms));
function pinnedCoreDirectory():string{
  assert.equal(process.platform,'win32');assert.equal(process.arch,'x64');
  assert.equal(process.env.GITHUB_ACTIONS,'true');
  assert.equal(process.env.TIMOR_QA_CORE_APPROVED,'isolated-windows-loopback-only');
  assert.equal(WINDOWS_CORE_ENABLED,false);
  const root=process.env.RUNNER_TEMP,id=process.env.GITHUB_RUN_ID,attempt=process.env.GITHUB_RUN_ATTEMPT;
  assert(root&&id&&attempt&&/^\d+$/.test(id)&&/^\d+$/.test(attempt));
  const folder=path.join(fs.realpathSync.native(root),'timor-core-account-'+id+'-'+attempt,'verified');
  assert.equal(fs.realpathSync.native(folder).toLowerCase(),folder.toLowerCase());
  assert(fs.lstatSync(folder).isDirectory()&&!fs.lstatSync(folder).isSymbolicLink());
  assert.deepEqual(fs.readdirSync(folder).sort(),['LICENSE','libcronet.dll','sing-box.exe'].sort());
  const pins=CORE_ARCHIVES.windowsX64;
  for(const [name,digest] of [['sing-box.exe',pins.executableSha256],['libcronet.dll',pins.librarySha256],['LICENSE','bb3805862b583aee73ad6f7805ec634747a37257a637a3069857843f05ea589c']]){
    const f=path.join(folder,name),st=fs.lstatSync(f);assert(st.isFile()&&!st.isSymbolicLink()&&st.size>0&&st.size<=134217728);
    const bytes=fs.readFileSync(f);assert.equal(shaBytes(bytes),digest,'Pinned core member mismatch: '+name);
    if(name.endsWith('.exe')||name.endsWith('.dll')){
      const pe=bytes.readUInt32LE(60);assert.equal(bytes.subarray(0,2).toString('ascii'),'MZ');assert.equal(bytes.subarray(pe,pe+4).toString('hex'),'50450000');
      assert.equal(bytes.readUInt16LE(pe+4),0x8664);assert.equal(bytes.readUInt16LE(pe+24),0x20b);
      assert.equal(bytes.readUInt32LE(pe+24+112+32),0);assert.equal(bytes.readUInt32LE(pe+24+112+36),0);
    }
  }
  return folder;
}
function fixedPowerShell(code:string):string{
  const sys=process.env.SystemRoot;assert(sys&&path.win32.isAbsolute(sys));
  return execFileSync(path.join(sys,'System32','WindowsPowerShell','v1.0','powershell.exe'),['-NoProfile','-NonInteractive','-Command',code],{encoding:'utf8',timeout:6000,windowsHide:true,stdio:['ignore','pipe','ignore'],env:{SystemRoot:sys,WINDIR:sys,PATH:path.join(sys,'System32')}}).trim();
}
function ownerMatches(port:number,pid:number):boolean{
  assert(Number.isInteger(port)&&port>1023&&port<=65535&&Number.isInteger(pid)&&pid>0);
  // Read only the exact loopback listener; do not emit any process list or PID.
  return fixedPowerShell(`$ErrorActionPreference='Stop'; $p=@(Get-NetTCPConnection -LocalAddress '127.0.0.1' -LocalPort ${port} -State Listen -ErrorAction Stop); if($p.Count -eq 1 -and $p[0].OwningProcess -eq ${pid}){'true'}else{'false'}`)==='true';
}
function requireNonElevated(){
  const result=fixedPowerShell("$p=[Security.Principal.WindowsPrincipal]::new([Security.Principal.WindowsIdentity]::GetCurrent()); if($p.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)){'elevated'}else{'non-elevated'}");
  assert.equal(result,'non-elevated','Hosted runner token is elevated; fail closed, do not request or work around privileges');
}
function coreProcess(folder:string,mode:'check'|'run',config:string){
  assert(mode==='check'||mode==='run');
  const sys=process.env.SystemRoot;assert(sys&&path.win32.isAbsolute(sys));
  const child=spawn(path.join(folder,'sing-box.exe'),[mode,'-c','stdin'],{cwd:folder,shell:false,windowsHide:true,stdio:['pipe','pipe','pipe'],env:{SystemRoot:sys,WINDIR:sys,PATH:path.join(sys,'System32'),TEMP:folder,TMP:folder}});
  child.stdout.resume();child.stderr.resume();child.stdin.on('error',()=>undefined);
  let settled=false;
  const closed=new Promise<{code:number|null;signal:NodeJS.Signals|null}>((resolve,reject)=>{
    child.once('error',()=>{settled=true;reject(Error('core process launch failed'));});
    child.once('close',(code,signal)=>{settled=true;resolve({code,signal});});
  });void closed.catch(()=>undefined);
  child.stdin.end(config);
  const stop=()=>{if(!settled&&child.exitCode===null&&child.signalCode===null)child.kill();};
  return {child,closed,stop,settled:()=>settled};
}
async function reserveLoopbackPort(){
  const s=createTcpServer();try{return await new Promise<number>((resolve,reject)=>{s.once('error',reject);s.listen({host:'127.0.0.1',port:0,exclusive:true},()=>{const a=s.address();assert(a&&typeof a!=='string');resolve(a.port);});});}
  finally{await new Promise<void>(resolve=>s.close(()=>resolve()));}
}
function connectStatus(port:number):Promise<boolean>{
  return new Promise(resolve=>{const s=createConnection({host:'127.0.0.1',port});let done=false;const finish=(v:boolean)=>{if(done)return;done=true;s.destroy();resolve(v);};s.once('connect',()=>finish(true));s.once('error',()=>finish(false));s.setTimeout(500,()=>finish(false));});
}
function throughCore(proxyPort:number,targetPort:number,creds?:{user:string;pass:string}):Promise<{status:number;body:string}>{
  // Both ports are generated by this fixture. Caller never supplies host or arbitrary URL.
  assert(Number.isInteger(proxyPort)&&Number.isInteger(targetPort));
  return new Promise((resolve,reject)=>{
    const headers:Record<string,string>={host:'127.0.0.1:'+targetPort};
    if(creds)headers['proxy-authorization']='Basic '+Buffer.from(creds.user+':'+creds.pass).toString('base64');
    const req=http.request({hostname:'127.0.0.1',port:proxyPort,path:'http://127.0.0.1:'+targetPort+'/core-fixture',method:'GET',agent:false,headers},res=>{
      let body='';res.setEncoding('utf8');res.on('data',v=>body+=v);res.on('aborted',()=>reject(Error('core request aborted')));res.on('error',()=>reject(Error('core response failed')));res.once('end',()=>resolve({status:res.statusCode!,body}));
    });req.setTimeout(1500,()=>req.destroy(Error('core request timeout')));req.on('error',()=>reject(Error('core request failed')));req.end();
  });
}

async function actualCoreCase(kind:'logout'|'entitlement'){
  requireNonElevated();const folder=pinnedCoreDirectory(),f=fixture();
  let hits=0,deniedHits=0,hold=false,arrived!:()=>void,release!:()=>void;
  const arrival=new Promise<void>(resolve=>{arrived=resolve;});
  const releaseGate=new Promise<void>(resolve=>{release=resolve;});
  const target=http.createServer(async(req,res)=>{assert.equal(req.url,'/core-fixture');hits++;if(hold){arrived();await releaseGate;}if(!res.destroyed){res.writeHead(200);res.end('official-core-loopback-fixture');}});
  const denied=http.createServer((_req,res)=>{deniedHits++;res.writeHead(200);res.end('denied-fixture-target');});
  const sockets=new Set<Socket>();for(const s of [target,denied])s.on('connection',c=>{sockets.add(c);c.on('close',()=>sockets.delete(c));});
  let child:ReturnType<typeof coreProcess>|null=null,checking:ReturnType<typeof coreProcess>|null=null;
  let live:VpnAuthorizationLease|null=null,secret:{user:string;pass:string}|null=null,stopRequested=false;
  const oldStop=f.ports.stopAndForget;
  f.ports.stopAndForget=()=>{oldStop();live=null;secret=null;stopRequested=true;if(child)child.stop();if(checking)checking.stop();return false;};
  try{
    const targetPort=await listenLocal(target),deniedPort=await listenLocal(denied),proxyPort=await reserveLoopbackPort();
    assert.equal(new Set([targetPort,deniedPort,proxyPort]).size,3);
    const lease=await f.seam.authorize();assert(f.seam.current(lease));live=lease;
    const creds={user:randomBytes(16).toString('hex'),pass:randomBytes(32).toString('hex')};secret=creds;
    // Fixed route: only exact local IP + port is direct; all remaining traffic
    // rejected. No DNS, remote outbound, system-proxy, tun, service or API.
    const config=JSON.stringify({log:{disabled:true},inbounds:[{type:'mixed',tag:'qa-local',listen:'127.0.0.1',listen_port:proxyPort,users:[{username:creds.user,password:creds.pass}],set_system_proxy:false}],outbounds:[{type:'direct',tag:'qa-direct'}],route:{rules:[{ip_cidr:['127.0.0.1/32'],port:[targetPort],action:'route',outbound:'qa-direct'},{action:'reject'}],final:'qa-direct'}});
    checking=coreProcess(folder,'check',config);const result=await bounded(checking.closed,4000);assert.equal(result.code,0,'Pinned core config check failed');checking=null;
    assert(live===lease&&f.seam.current(lease)&&secret===creds);pinnedCoreDirectory();
    child=coreProcess(folder,'run',config);assert(Number.isInteger(child.child.pid)&&child.child.pid!>0);
    let ready=false;for(let i=0;i<30;i++){if(child.settled())throw Error('Core exited before readiness');if(await connectStatus(proxyPort)){ready=true;break;}await pause(100);}
    assert(ready,'Core listener did not become ready');assert(ownerMatches(proxyPort,child.child.pid!),'Listener does not belong to exact spawned child');
    // No false positive if authentication or route is wrong.
    const unauth=await throughCore(proxyPort,targetPort).catch(()=>null);assert(!unauth||unauth.status!==200);assert.equal(hits,0);
    const wrong=await throughCore(proxyPort,targetPort,{user:'wrong',pass:'wrong'}).catch(()=>null);assert(!wrong||wrong.status!==200);assert.equal(hits,0);
    const blocked=await throughCore(proxyPort,deniedPort,creds).catch(()=>null);assert(!blocked||blocked.status!==200);assert.equal(deniedHits,0);
    assert.deepEqual(await throughCore(proxyPort,targetPort,creds),{status:200,body:'official-core-loopback-fixture'});assert.equal(hits,1);
    hold=true;const pending=throughCore(proxyPort,targetPort,creds).then(()=>false,()=>true);await bounded(arrival);
    if(kind==='logout'){f.seam.revoke();f.setIdentity(null);}else{f.permissions.allowed.vpn=false;await assert.rejects(f.seam.authorize());}
    assert(stopRequested&&!live&&!secret&&!f.seam.current(lease)&&f.seam.blocked());
    // Direct owned ChildProcess close, not a native Job/whole-tree assertion.
    const exit=await bounded(child.closed,4000);assert(child.settled());assert(exit.code!==null||exit.signal!==null);
    release();assert(await bounded(pending));
    assert.equal(await connectStatus(proxyPort),false);await assert.rejects(throughCore(proxyPort,targetPort,creds));
    assert.equal(hits,2);assert.equal(deniedHits,0);await assert.rejects(f.seam.authorize());
    console.log('Official pinned core loopback direct child exit and listener closure: '+kind+' PASS');
  }finally{
    release();if(checking){checking.stop();await bounded(checking.closed,4000);}
    if(child){child.stop();await bounded(child.closed,4000);}
    for(const s of sockets)s.destroy();if(target.listening)await closeLocal(target);if(denied.listening)await closeLocal(denied);
  }
}
test('official Windows core: signed account logout closes exact direct child and listener', {timeout:30000}, async()=>actualCoreCase('logout'));
test('official Windows core: observed server entitlement revoke closes exact direct child and listener', {timeout:30000}, async()=>actualCoreCase('entitlement'));
