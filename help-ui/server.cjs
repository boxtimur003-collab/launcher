'use strict';
const assert=require('node:assert/strict');
const http=require('node:http');
const fs=require('node:fs');
const path=require('node:path');
const {createHelpBroker}=require('../functions/help-broker.cjs');
const HOST='synthetic-friend',OWNER='synthetic-owner';
const registeredAt=Math.floor(Date.now()/1000)-10, revoked=new Set(), counts={};
const rows=new Map([['friendships/'+HOST+'_'+OWNER,{status:'accepted',users:[HOST,OWNER]}]]);
let queue=Promise.resolve();
const store={
 doc:path=>({path}),
 runTransaction(fn){
  const job=queue.then(async()=>{
   const copy=new Map([...rows].map(([key,v])=>[key,structuredClone(v)]));let wrote=false;
   const tx={get:async r=>{assert.equal(wrote,false);return{exists:copy.has(r.path),data:()=>copy.get(r.path)};},
    create:(r,v)=>{wrote=true;assert.equal(copy.has(r.path),false);copy.set(r.path,structuredClone(v));},
    set:(r,v,o)=>{wrote=true;copy.set(r.path,structuredClone(o?.merge?{...copy.get(r.path),...v}:v));},
    update:(r,v)=>{wrote=true;assert.equal(copy.has(r.path),true);copy.set(r.path,structuredClone({...copy.get(r.path),...v}));},
    delete:r=>{wrote=true;copy.delete(r.path);}};
   const out=await fn(tx);rows.clear();for(const [k,v]of copy)rows.set(k,v);return out;
  });queue=job.catch(()=>undefined);return job;
 }
};
const auth={verifyIdToken:async token=>{
 if(![HOST,OWNER].includes(token)||revoked.has(token))throw Error('fixture auth rejected');
 return {uid:token,auth_time:registeredAt,exp:registeredAt+3600,email_verified:true};
}};
const broker=createHelpBroker({auth,firestore:store,serverTimestamp:()=>Date.now(),pinnedOwnerUid:OWNER,enabled:true,requireTrustedPeer:true,peerGuard:async({uid,authTime})=>[HOST,OWNER].includes(uid)&&!revoked.has(uid)&&authTime===registeredAt});
const ROOT=__dirname;
function send(res,code,body,mime='application/json'){
 res.writeHead(code,{'Content-Type':mime,'Cache-Control':'no-store','Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self'; frame-src 'none'; base-uri 'none'; form-action 'none'",'X-Frame-Options':'DENY','X-Content-Type-Options':'nosniff','Permissions-Policy':'camera=(), microphone=(), display-capture=()'});
 res.end(body);
}
const server=http.createServer(async(req,res)=>{
  try{
   const expected='127.0.0.1:'+server.address().port;
   if(req.headers.host!==expected)return send(res,403,'{}');
   const url=req.url;
   if(req.method==='GET'){
    if(url==='/host'||url==='/owner')return send(res,200,fs.readFileSync(path.join(ROOT,'index.html')),'text/html; charset=utf-8');
    if(url==='/fixture.js'||url==='/fixture.css')return send(res,200,fs.readFileSync(path.join(ROOT,url==='/fixture.js'?'fixture.js':'fixture.css')),url.endsWith('js')?'text/javascript; charset=utf-8':'text/css; charset=utf-8');
    if(url==='/favicon.ico')return send(res,404,'{}');
    if(url==='/report'){
      const sessions=[...rows].filter(([k])=>k.startsWith('helpBrokerSessions/')).map(([,s])=>({phase:s.phase,actionCount:s.actionSeq}));
      return send(res,200,JSON.stringify({counts,sessions,revoked:revoked.has(OWNER)}));
    }
   }
   if(req.method!=='POST'||!['/rpc','/fixture-revoke'].includes(url))return send(res,404,'{}');
   const role=req.headers['x-fixture-role'], uid=role==='host'?HOST:role==='owner'?OWNER:null;
   if(!uid||req.headers.origin!=='http://'+expected)return send(res,403,'{}');
   if(url==='/fixture-revoke'){
     if(uid!==OWNER)return send(res,403,'{}');
     revoked.add(uid);return send(res,200,'{}');
   }
   if(req.headers['content-type']!=='application/json')return send(res,415,'{}');
   let bytes=0,body='';for await(const chunk of req){bytes+=chunk.length;if(bytes>8192)return send(res,413,'{}');body+=chunk;}
   const data=JSON.parse(body);
   const answer=await broker({auth:{uid},rawRequest:{headers:{authorization:'Bearer '+uid}},data});
   const op=data.op??data.action;counts[op]=(counts[op]??0)+1;
   return send(res,200,JSON.stringify(answer));
  }catch{if(!res.headersSent)send(res,403,'{}');}
});
server.listen(0,'127.0.0.1',()=>{assert.equal(server.address().address,'127.0.0.1');console.log('FIXTURE_PORT='+server.address().port);});
process.on('SIGTERM',()=>{server.closeAllConnections();server.close(()=>process.exit(0));});