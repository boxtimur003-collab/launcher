/** Explicit isolated synthetic runtime QA. No user profile, internet destination, system proxy or TUN. */
import {spawn,spawnSync,type ChildProcess} from 'node:child_process';
import http from 'node:http';
import net from 'node:net';
import {randomBytes} from 'node:crypto';
import assert from 'node:assert/strict';
import {DIRECTORY,EXECUTABLE,verifyPinnedLab,labEnv} from './vpn-core-qa-pin';

const HOST='127.0.0.1';
const env=labEnv();
const bufferLimit=1024;
type Exit={code:number|null;signal:NodeJS.Signals|null;error?:true};
type Running={child:ChildProcess;closed:Promise<Exit>;exit?:Exit};
let active:Running|null=null;
let phase='provenance';
const sleep=(ms:number)=>new Promise<void>(r=>setTimeout(r,ms));
async function bounded<T>(task:Promise<T>,ms:number):Promise<T|null>{
  return new Promise(resolve=>{const timer=setTimeout(()=>resolve(null),ms);void task.then(v=>{clearTimeout(timer);resolve(v);},()=>{clearTimeout(timer);resolve(null);});});
}
function closeServer(server:net.Server):Promise<void>{return new Promise(resolve=>{server.close(()=>resolve());});}
async function listen(server:net.Server):Promise<number>{
  return new Promise((resolve,reject)=>{
    server.once('error',reject);server.listen(0,HOST,()=>{server.removeListener('error',reject);const a=server.address();if(!a||typeof a==='string')reject(Error('loopback bind failed'));else resolve(a.port);});
  });
}
async function reservePort():Promise<number>{
  const s=net.createServer();const p=await listen(s);await closeServer(s);return p;
}
// This function is QA-only. All addresses, tags, actions and settings are hardcoded. Only OS-assigned ports vary.
function syntheticConfig(proxyPort:number,targetPort:number,username:string,password:string):string{
  for(const p of [proxyPort,targetPort])assert(Number.isInteger(p)&&p>1024&&p<=65535);
  assert(/^[a-f0-9]{24}$/.test(username)&&/^[a-f0-9]{32}$/.test(password));
  return JSON.stringify({
    log:{disabled:true},
    inbounds:[{type:'mixed',tag:'qa-in',listen:HOST,listen_port:proxyPort,users:[{username,password}],set_system_proxy:false}],
    outbounds:[{type:'direct',tag:'qa-direct'}],
    // Exactly one destination is allowed. No DNS, TUN, generic system route or external target.
    route:{rules:[{ip_cidr:[HOST+'/32'],port:[targetPort],action:'route',outbound:'qa-direct'},{action:'reject'}],final:'qa-direct'},
  });
}
function start(config:string):Running{
  phase='provenance';verifyPinnedLab();
  phase='config check';const checked=spawnSync(EXECUTABLE,['check','-c','stdin'],{cwd:DIRECTORY,env,input:config,stdio:['pipe','ignore','ignore'],timeout:10000,killSignal:'SIGKILL',shell:false});
  assert.equal(checked.status,0,'synthetic config check failed');
  phase='core startup';const child=spawn(EXECUTABLE,['run','-c','stdin'],{cwd:DIRECTORY,env,stdio:['pipe','ignore','ignore'],shell:false,windowsHide:true});
  const running={} as Running;running.child=child;
  running.closed=new Promise(resolve=>{
    child.once('error',()=>{running.exit={code:null,signal:null,error:true};resolve(running.exit);});
    child.once('close',(code,signal)=>{running.exit={code,signal};resolve(running.exit);});
  });
  active=running;
  child.stdin?.on('error',()=>undefined);
  child.stdin?.end(config);
  return running;
}
function probe(port:number,ms=200):Promise<boolean>{
  return new Promise(resolve=>{
    const socket=net.createConnection({host:HOST,port});let done=false;
    const finish=(ok:boolean)=>{if(done)return;done=true;socket.destroy();resolve(ok);};
    socket.once('connect',()=>finish(true));socket.once('error',()=>finish(false));socket.setTimeout(ms,()=>finish(false));
  });
}
async function ready(r:Running,port:number):Promise<void>{
  const deadline=Date.now()+3000;
  while(Date.now()<deadline&&!r.exit){if(await probe(port))return;await sleep(50);}
  throw Error('synthetic core not ready');
}
async function stop(r:Running,force=false):Promise<Exit>{
  if(!r.exit)r.child.kill(force?'SIGKILL':'SIGTERM');
  let ended=await bounded(r.closed,2000);
  if(!ended){r.child.kill('SIGKILL');ended=await bounded(r.closed,2000);}
  assert(ended&&!ended.error,'synthetic core exit not confirmed');
  if(active===r)active=null;
  return ended;
}
function request(proxy:number,destination:number,auth?:string):Promise<{status:number;body:string}|null>{
  return new Promise(resolve=>{
    let done=false;const finish=(v:{status:number;body:string}|null)=>{if(done)return;done=true;resolve(v);};
    const req=http.request({hostname:HOST,port:proxy,path:'http://'+HOST+':'+destination+'/qa',method:'GET',agent:false,headers:auth?{'Proxy-Authorization':'Basic '+auth}:{}},res=>{
      const chunks:Buffer[]=[];let total=0;
      res.on('data',(chunk:Buffer)=>{total+=chunk.length;if(total>bufferLimit){req.destroy();finish(null);}else chunks.push(chunk);});
      res.on('end',()=>finish({status:res.statusCode??0,body:Buffer.concat(chunks).toString('utf8')}));
      res.on('error',()=>finish(null));
    });
    req.setTimeout(1500,()=>{req.destroy();finish(null);});req.on('error',()=>finish(null));req.end();
  });
}
async function run():Promise<void>{
  verifyPinnedLab();
  let allowedHits=0,deniedHits=0;const marker='timor-qa-'+randomBytes(8).toString('hex');
  const target=http.createServer((req,res)=>{allowedHits++;if(req.url==='/qa'){res.writeHead(200,{'Content-Type':'text/plain'});res.end(marker);}else{res.writeHead(404);res.end();}});
  const denied=http.createServer((_req,res)=>{deniedHits++;res.writeHead(500);res.end('forbidden');});
  try{
    phase='loopback bind';const targetPort=await listen(target),deniedPort=await listen(denied);
    for(const force of [false,true]){
      const port=await reservePort(),username=randomBytes(12).toString('hex'),password=randomBytes(16).toString('hex');
      const auth=Buffer.from(username+':'+password).toString('base64');
      const before=allowedHits;
      const r=start(syntheticConfig(port,targetPort,username,password));
      try{
        phase='ready';await ready(r,port);
        phase='authentication';const unauthorized=await request(port,targetPort);
        assert(!unauthorized||unauthorized.status===407,'local proxy authentication was not required');
        assert.equal(allowedHits,before,'unauthenticated request reached target');
        phase='payload';const result=await request(port,targetPort,auth);
        assert.deepEqual(result,{status:200,body:marker},'synthetic payload mismatch');
        assert.equal(allowedHits,before+1);
        phase='reject';const rejected=await request(port,deniedPort,auth);
        assert(!rejected||rejected.status>=400,'unlisted target received a successful response');
        assert.equal(deniedHits,0,'unlisted loopback target was contacted');
      }finally{
        const ended=await stop(r,force);
        if(process.platform==='linux'){
          if(force)assert.equal(ended.signal,'SIGKILL','forced-exit test did not terminate child');
          else assert.equal(ended.code,0,'graceful exit did not complete successfully');
        }else{
          // Node.kill on Windows terminates a process; not proof of graceful CTRL_BREAK/TUN rollback.
          assert(ended.code!==null||ended.signal!==null,'Windows process exit not confirmed');
        }
      }
      phase='listener cleanup';assert.equal(await probe(port),false,'core listener remained after exit');
      console.log(force?'PASS forced crash exit and listener cleanup':process.platform==='win32'?'PASS local authenticated synthetic transfer, reject rule and requested stop/exit cleanup':'PASS local authenticated synthetic transfer, reject rule and graceful cleanup');
    }
    assert.equal(allowedHits,2);assert.equal(deniedHits,0);
    console.log('PASS 2 synthetic transfers, no other destinations, no remaining core children or listeners.');
  }finally{
    if(active)await stop(active,true);
    target.closeAllConnections();denied.closeAllConnections();
    await Promise.all([closeServer(target),closeServer(denied)]);
    assert(!target.listening&&!denied.listening);
  }
}
function emergency():void{if(active&&!active.exit)active.child.kill('SIGKILL');process.exitCode=1;}
process.once('SIGINT',emergency);process.once('SIGTERM',emergency);process.once('exit',()=>{if(active&&!active.exit)active.child.kill('SIGKILL');});
void run().catch(()=>{emergency();console.error('Loopback QA failed at '+phase+'; no external connection attempted.');process.exitCode=1;});
