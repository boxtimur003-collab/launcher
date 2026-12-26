const http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..'),route='/owner-self-diagnostic/';
let worker='old',state='placeholder',requests=0;
const disabled='{"v":1,"enabled":false,"id":null,"expiresAt":null}';
const page='<!doctype html><meta charset=utf-8><title>Synthetic loopback</title><p>Temporary synthetic placeholder</p><button>Check fixture permit</button><output data-result="idle" data-fake-auth-calls="0"></output><script src="/fixture.js"></script>';
const send=(r,status,type,body)=>{r.writeHead(status,{'Content-Type':type,'Cache-Control':'no-store','Content-Security-Policy':"default-src 'self'; script-src 'self'; connect-src 'self'; worker-src 'self'; object-src 'none'; base-uri 'none'"});r.end(body);};
const server=http.createServer((q,r)=>{
 if(q.headers.host!=='127.0.0.1:4197')return send(r,400,'text/plain','bad host');
 const u=new URL(q.url,'http://127.0.0.1:4197');
 if(q.method==='POST'&&u.pathname==='/control'){
   const v=u.searchParams.get('mode');if(v==='new')worker='new';else if(['placeholder','disabled','missing','failure','removed'].includes(v))state=v;else return send(r,400,'text/plain','bad');
   return send(r,200,'text/plain','ok');
 }
 if(q.method!=='GET')return send(r,405,'text/plain','no');
 if(u.pathname==='/count')return send(r,200,'application/json',JSON.stringify({requests}));
 if(u.pathname==='/sw.js')return send(r,200,'text/javascript',fs.readFileSync(path.join(root,'exact',worker+'-sw.js')));
 if(u.pathname==='/ordinary')return send(r,200,'text/html','<!doctype html><p>Ordinary original</p>');
 if(u.pathname==='/fixture.js')return send(r,200,'text/javascript',fs.readFileSync(path.join(root,'proof/build/fixture.js')));
 if(u.pathname===route+'permit.json'){requests++;if(state==='failure')return q.socket.destroy();if(state==='missing'||state==='removed')return send(r,404,'text/plain','absent');return send(r,200,'application/json',disabled);}
 if(u.pathname===route){if(state==='failure')return q.socket.destroy();if(state==='removed')return send(r,404,'text/plain','withdrawn');return send(r,200,'text/html',page);}
 if(u.pathname===route+'synthetic.js'||u.pathname==='/owner-self-diagnostic-sibling')return send(r,200,'text/plain','synthetic ordinary boundary');
 return send(r,404,'text/plain','not found');
});
server.listen(4197,'127.0.0.1',()=>console.log('READY'));
