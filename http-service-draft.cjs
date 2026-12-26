'use strict';
/** Standalone loopback-only HTTP transport. Production entry is hard-disabled.
 * No general RPC, no user UID from body, no log token or request body, no OS control. */
const http=require('node:http');
const HOSTVDS_GUIDANCE_READY=false;
const ROUTES=new Set(['/v1/owner-enrollment','/v1/help-broker']);
const BODY_MAX=4096,RESPONSE_MAX=16384,REQUEST_MS=8000,MAX_INFLIGHT=32;
const GLOBAL_PER_MIN=1200,UID_PER_MIN=120,ENROLL_PER_MIN=6,MAX_UID_BUCKETS=1024;
const reject=()=>Error('Scoped service unavailable');
const uidOk=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(v)&&v!=='timor-worker-v1'&&!/^__.*__$/.test(v);
function exact(v,ks){return !!v&&typeof v==='object'&&!Array.isArray(v)&&[Object.prototype,null].includes(Object.getPrototypeOf(v))&&Reflect.ownKeys(v).length===ks.length&&ks.every(k=>Object.hasOwn(v,k)&&Object.getOwnPropertyDescriptor(v,k).enumerable&&Object.hasOwn(Object.getOwnPropertyDescriptor(v,k),'value'));}
function exactOrigin(raw){
 if(typeof raw!=='string'||raw.length>254||raw==='null')throw reject();
 const u=new URL(raw);
 if(u.protocol!=='https:'||u.username||u.password||u.pathname!=='/'||u.search||u.hash||u.origin!==raw||!u.hostname.includes('.')||u.hostname==='localhost'||/^[\d.]+$/.test(u.hostname)||u.hostname.startsWith('['))throw reject();
 return raw;
}
function makeHttpServer({auth,enrollment,guidance,allowedOrigin,clock=()=>Date.now()}){
 const origin=exactOrigin(allowedOrigin);
 if(!auth||typeof auth.verifyIdToken!=='function'||typeof enrollment?.call!=='function'||typeof guidance?.call!=='function')throw reject();
 let global={start:0,count:0},inflight=0;
 const callers=new Map();
 function hit(bucket,limit,at){if(at<bucket.start||at-bucket.start>=60000){bucket.start=at;bucket.count=0;}if(bucket.count>=limit)return false;bucket.count++;return true;}
 function perUid(uid,route,at){
  for(const [k,v] of callers)if(at-v.last>=60000)callers.delete(k);
  let b=callers.get(uid);if(!b){if(callers.size>=MAX_UID_BUCKETS)return false;b={all:{start:at,count:0},enroll:{start:at,count:0},last:at};callers.set(uid,b);}b.last=at;
  return hit(b.all,UID_PER_MIN,at)&&(route!=='/v1/owner-enrollment'||hit(b.enroll,ENROLL_PER_MIN,at));
 }
 function cors(res){res.setHeader('Access-Control-Allow-Origin',origin);res.setHeader('Vary','Origin');}
 function answer(res,code,body){
  if(res.destroyed||res.writableEnded||res.headersSent)return;
  const bytes=Buffer.from(JSON.stringify(body),'utf8');
  if(bytes.length>RESPONSE_MAX){res.writeHead(500,{'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end('{"error":"unavailable"}');return;}
  res.writeHead(code,{'Content-Type':'application/json','Content-Length':bytes.length,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'});res.end(bytes);
 }
 const generic={error:'unavailable'};
 const server=http.createServer({maxHeaderSize:8192,requestTimeout:10000,headersTimeout:5000,keepAliveTimeout:1000},async(req,res)=>{
  let completed=false,deadline;
  const finish=(code,result)=>{if(!completed){completed=true;answer(res,code,result);}};
  try{
   if(req.socket.remoteAddress!=='127.0.0.1'||req.headers.origin!==origin||!ROUTES.has(req.url))return finish(403,generic);
   cors(res);
   if(req.method==='OPTIONS'){
    const method=req.headers['access-control-request-method'],headers=req.headers['access-control-request-headers'];
    const listed=typeof headers==='string'?headers.toLowerCase().split(',').map(s=>s.trim()):[];
    if(method!=='POST'||listed.some(h=>!['authorization','content-type'].includes(h)))return finish(403,generic);
    res.writeHead(204,{'Access-Control-Allow-Methods':'POST','Access-Control-Allow-Headers':'Authorization, Content-Type','Access-Control-Max-Age':'300','Cache-Control':'no-store'});res.end();return;
   }
   if(req.method!=='POST'||!/^application\/json(?:;\s*charset=utf-8)?$/i.test(req.headers['content-type']??''))return finish(400,generic);
   const length=req.headers['content-length'];
   if(length!==undefined&&(!/^\d+$/.test(length)||Number(length)>BODY_MAX))return finish(413,generic);
   const bearer=req.headers.authorization;
   if(typeof bearer!=='string'||bearer.length>8192||!/^Bearer [A-Za-z0-9_.-]+$/.test(bearer))return finish(403,generic);
   const start=clock();if(!Number.isSafeInteger(start)||start<=0||!hit(global,GLOBAL_PER_MIN,start)||inflight>=MAX_INFLIGHT)return finish(429,generic);
   inflight++;
   try{
    // Bounded response only. Firestore transaction can't be safely cancelled by
    // HTTP timeout; retain inflight slot until the operation really settles.
    deadline=setTimeout(()=>finish(504,generic),REQUEST_MS);
    const chunks=[];let n=0;
    for await(const c of req){n+=c.length;if(n>BODY_MAX){finish(413,generic);req.destroy();return;}chunks.push(c);}
    if(completed||n===0||req.aborted)return finish(400,generic);
    const envelope=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks)));
    if(!exact(envelope,['data'])||!envelope.data||typeof envelope.data!=='object'||Array.isArray(envelope.data))return finish(400,generic);
    const t=await auth.verifyIdToken(bearer.slice(7),true);
    if(completed||!t||!uidOk(t.uid)||t.sub!==t.uid||t.email_verified!==true||t.timorWorker===true)return finish(403,generic);
    if(!perUid(t.uid,req.url,clock()))return finish(429,generic);
    const reply=req.url==='/v1/owner-enrollment'?{result:await enrollment.call(bearer,envelope.data)}:await guidance.call(bearer.slice(7),envelope);
    if(!exact(reply,['result']))return finish(403,generic);
    // Each underlying scoped service rechecks actor/pin at transaction return.
    finish(200,reply);
   }finally{clearTimeout(deadline);inflight--;}
  }catch{finish(403,generic);}
 });
 server.maxConnections=64;
 server.on('clientError',(_error,socket)=>{if(socket.writable)socket.end('HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n');else socket.destroy();});
 return server;
}
function listenLoopback(server,port,fixture=false){
 if(!Number.isInteger(port)||port<0||port>65535||(!fixture&&port<1024)||(fixture&&port!==0&&port<1024))throw reject();
 return new Promise((resolve,rejectListen)=>{server.once('error',rejectListen);server.listen({host:'127.0.0.1',port,exclusive:true},()=>{server.removeListener('error',rejectListen);resolve(server.address());});});
}
function makeHttpFixture(config){
 if(config?.allowedOrigin!=='https://owner-guidance.example.invalid')throw reject();
 return makeHttpServer(config);
}
async function startProduction(){
 if(!HOSTVDS_GUIDANCE_READY)throw reject();
 const {createProductionScopedFirebasePorts}=require('./scoped-firebase-adapter.cjs');
 const {createProductionOwnerEnrollment}=require('./owner-enrollment-draft.cjs');
 const {createProductionEnrolledHelpBoundary}=require('./enrolled-help-boundary-draft.cjs');
 const allowedOrigin=exactOrigin(process.env.TIMOR_GUIDANCE_ALLOWED_ORIGIN||'https://timurcall.web.app');
 const rawPort=process.env.TIMOR_GUIDANCE_PORT||'18743';if(!/^\d{4,5}$/.test(rawPort))throw reject();const port=Number(rawPort);
 const ports=createProductionScopedFirebasePorts();
 const enrollment=createProductionOwnerEnrollment({ports:ports.enrollmentPorts});
 const guidance=createProductionEnrolledHelpBoundary(ports.helpPorts);
 const server=makeHttpServer({auth:ports.helpPorts.auth,enrollment,guidance,allowedOrigin});
 await listenLoopback(server,port);
 for(const sig of ['SIGINT','SIGTERM'])process.once(sig,()=>{server.close(()=>process.exit(0));setTimeout(()=>process.exit(1),10000).unref();});
 return server;
}
if(require.main===module)startProduction().catch(()=>{console.error('Own guidance service disabled or unavailable.');process.exitCode=1;});
module.exports={HOSTVDS_GUIDANCE_READY,makeHttpFixture,listenLoopback,startProduction};
