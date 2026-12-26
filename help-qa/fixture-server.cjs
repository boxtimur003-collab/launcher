'use strict';
const assert=require('node:assert/strict'),http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const {createHash}=require('node:crypto'),{createHelpBroker}=require('../functions/help-broker.cjs');
const HOST='synthetic-friend',OWNER='synthetic-owner',mode=process.argv[2];assert.ok(['normal','reject','hold'].includes(mode));
const base=__dirname,assets=new Map([['/fixture.js',['build/browser-fixture.js','application/javascript; charset=utf-8']],['/fixture.css',['build/browser-fixture.css','text/css; charset=utf-8']]]);
const rows=new Map([['friendships/'+[HOST,OWNER].sort().join('_'),{status:'accepted',users:[HOST,OWNER].sort()}]]);let queue=Promise.resolve();
const store={doc:path=>({path}),runTransaction(fn){const job=queue.then(async()=>{const copy=new Map([...rows].map(([key,v])=>[key,structuredClone(v)]));let wrote=false;const tx={get:async(r)=>{assert.equal(wrote,false);return{exists:copy.has(r.path),data:()=>copy.get(r.path)};},create:(r,v)=>{wrote=true;assert.equal(copy.has(r.path),false);copy.set(r.path,structuredClone(v));},set:(r,v,o)=>{wrote=true;copy.set(r.path,structuredClone(o?.merge?{...copy.get(r.path),...v}:v));},update:(r,v)=>{wrote=true;assert.ok(copy.has(r.path));copy.set(r.path,structuredClone({...copy.get(r.path),...v}));},delete:r=>{wrote=true;copy.delete(r.path);}};const out=await fn(tx);rows.clear();for(const [k,v] of copy)rows.set(k,v);return out;});queue=job.catch(()=>undefined);return job;}};
const started=Math.floor(Date.now()/1000)-10,auth={verifyIdToken:async token=>{const uid=token==='qa-only-host'?HOST:token==='qa-only-owner'?OWNER:null;if(!uid)throw Error('wrong fixture identity');return{uid,auth_time:started,exp:started+3600,email_verified:true};}};
const broker=createHelpBroker({auth,firestore:store,serverTimestamp:()=>Date.now(),pinnedOwnerUid:OWNER,enabled:true,requireTrustedPeer:true,peerGuard:async({uid,authTime})=>(uid===HOST||uid===OWNER)&&authTime===started});
const counts={},attempts={},trace=[],fingerprints=new Set();let held=false,release=null,delivered=0,rejected=0;
let barrierArmed=false,hostWaiting=false,barrierUsed=false,barrierReleased=false,barrierTimedOut=false,releasePreBroker=null;const since=performance.now();
function log(row){trace.push({elapsedMs:Math.round(performance.now()-since),...row});if(trace.length>80)trace.shift();}
function sessionInfo(){const s=[...rows].find(([k])=>k.startsWith('helpBrokerSessions/'))?.[1];if(!s)return null;const now=Date.now(),h=rows.get('helpBrokerDevices/'+s.hostDevice),o=rows.get('helpBrokerDevices/'+s.helperDevice);return{phase:s.phase,hostAgeMs:now-s.hostHeartbeat,helperAgeMs:now-s.helperHeartbeat,hostDeviceAgeMs:h?now-h.lastBeat:null,helperDeviceAgeMs:o?now-o.lastBeat:null,leaseRemainingMs:s.expiresAt-now,pendingHintRemainingMs:s.pendingAction?s.pendingAction.expiresAt-now:null};}
function proof(){const sessions=[...rows].filter(([k])=>k.startsWith('helpBrokerSessions/')).map(([,s])=>({phase:s.phase,actionPending:!!s.pendingAction}));return {mode,counts,attempts,trace,independentKeys:fingerprints.size,held,delivered,rejected,sessions,sessionInfo:sessionInfo(),barrierArmed,hostWaiting,barrierUsed,barrierReleased,barrierTimedOut};}
function json(res,value,status=200){res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(value));}
const server=http.createServer(async(req,res)=>{
 let attempted=null;try{
  if(req.method==='GET'&&(req.url==='/host'||req.url==='/owner')){res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"});return res.end('<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Timor own guidance fixture</title><link rel="stylesheet" href="/fixture.css"><div id="root"></div><script src="/fixture.js" defer></script>');}
  if(req.method==='GET'&&assets.has(req.url)){const [file,type]=assets.get(req.url);res.writeHead(200,{'Content-Type':type,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});return res.end(fs.readFileSync(path.join(base,file)));}
  if(req.method==='GET'&&req.url==='/fixture-proof')return json(res,proof());
  if(req.method==='POST'&&req.url==='/fixture-arm'&&mode==='hold'&&!barrierArmed){const s=sessionInfo();if(!s||s.phase!=='active'||Math.max(s.hostAgeMs,s.helperAgeMs,s.hostDeviceAgeMs,s.helperDeviceAgeMs)>1200||s.pendingHintRemainingMs!==null||attempts['owner:action'])return json(res,{error:'fixture barrier requires fresh real grant'},409);barrierArmed=true;log({event:'prebroker barrier armed',session:sessionInfo()});return json(res,{ok:true});}
  if(req.method==='POST'&&req.url==='/fixture-release'&&mode==='hold'&&release){release();release=null;return json(res,{ok:true});}
  if(req.method!=='POST'||req.url!=='/rpc')return json(res,{error:'not found'},404);
  const localOrigin='http://127.0.0.1:'+server.address().port;if(req.headers.origin!==localOrigin||req.headers.host!==localOrigin.slice(7))return json(res,{error:'fixture origin'},403);
  const token=req.headers.authorization;const role=token==='Bearer qa-only-host'?'host':token==='Bearer qa-only-owner'?'owner':null;if(!role)return json(res,{error:'fixture auth'},403);
  let size=0;const chunks=[];for await(const chunk of req){size+=chunk.length;if(size>4096)throw Error('invalid fixture size');chunks.push(chunk);}const data=JSON.parse(Buffer.concat(chunks).toString('utf8')),uid=role==='host'?HOST:OWNER;
  const op=data.action==='command'?data.op:data.action;attempted=role+':'+op;attempts[attempted]=(attempts[attempted]||0)+1;
  // Hold a real already-signed host heartbeat *before* broker verification;
  // never create a packet, change a clock, or renew any lease in the fixture.
  if(mode==='hold'&&barrierArmed&&!barrierUsed&&role==='host'&&op==='heartbeat'){
   barrierUsed=true;hostWaiting=true;log({event:'real signed host heartbeat waiting before broker',session:sessionInfo()});
   await new Promise(resolve=>{const timer=setTimeout(()=>{barrierTimedOut=true;releasePreBroker=null;resolve();},1500);releasePreBroker=()=>{clearTimeout(timer);barrierReleased=true;releasePreBroker=null;resolve();};});hostWaiting=false;
  }
  const before=sessionInfo();
  const reply=await broker({auth:{uid},rawRequest:{headers:{authorization:token}},data});counts[attempted]=(counts[attempted]||0)+1;
  if(mode==='hold'&&role==='owner'&&op==='action'&&reply.phase==='active'&&releasePreBroker){log({event:'accepted owner action releases real host heartbeat',session:sessionInfo()});releasePreBroker();}
  log({role,op,result:'accepted',phase:reply.phase??null,hint:!!reply.action,remainingMs:reply.action?reply.action.expiresAt-Date.now():null,sessionPhase:[...rows].find(([k])=>k.startsWith('helpBrokerSessions/'))?.[1]?.phase??null,before,after:sessionInfo()});
  if(data.action==='issueDevice')fingerprints.add(createHash('sha256').update(JSON.stringify(data.publicKey)).digest('hex'));
  if(reply.action){delivered++;if(mode==='hold'&&role==='host'&&!held&&barrierReleased&&!barrierTimedOut&&reply.action.expiresAt>Date.now()){held=true;log({event:'actual broker-issued unexpired hint held before client response',remainingMs:reply.action.expiresAt-Date.now()});await new Promise(r=>{release=r;setTimeout(r,4500).unref();});release=null;}}
  return json(res,reply);
 }catch(error){rejected++;if(attempted)log({op:attempted,result:'rejected',code:typeof error?.code==='string'?error.code:'fixture-error'});if(!res.headersSent)json(res,{error:'fixture request rejected'},403);else res.end();}
});
server.listen(0,'127.0.0.1',()=>console.log(JSON.stringify({port:server.address().port,mode})));
