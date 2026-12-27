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
