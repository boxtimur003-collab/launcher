'use strict';
const assert=require('node:assert/strict'),http=require('node:http'),fs=require('node:fs'),path=require('node:path');
assert.equal(process.env.FIREBASE_AUTH_EMULATOR_HOST,'127.0.0.1:9197');assert.ok(!process.env.FIRESTORE_EMULATOR_HOST&&!process.env.FIREBASE_DATABASE_EMULATOR_HOST);
const root=path.resolve(__dirname,'..'),config=JSON.parse(fs.readFileSync(path.join(root,'firebase.web.json'))),rule=config.hosting.headers.at(-1),headers=Object.fromEntries(rule.headers.map(x=>[x.key,x.value]));
const csp=headers['Content-Security-Policy'].replace("connect-src 'self' https://identitytoolkit.googleapis.com https://securetoken.googleapis.com","connect-src 'self' http://127.0.0.1:9197");assert.ok(!csp.includes('googleapis.com'));
function handle(req,res){const url=new URL(req.url,'http://127.0.0.1');if(req.method!=='GET'){res.writeHead(405);return res.end();}
 if(url.pathname==='/sw.js'){res.writeHead(200,{'Content-Type':'application/javascript','Cache-Control':'no-cache'});return res.end(fs.readFileSync(path.join(root,'web/sw.js')));}
 if(url.pathname==='/ordinary'){res.writeHead(200,{'Content-Type':'text/html'});return res.end('<!doctype html><title>ordinary fixture</title><p>ordinary network page</p>');}
 if(url.pathname==='/help/fixture.js'){res.writeHead(200,{'Content-Type':'application/javascript','Cache-Control':'no-store'});return res.end(fs.readFileSync(path.join(__dirname,'build/fixture.js')));}
 if(url.pathname==='/login/'||url.pathname==='/help/'){res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':csp,'Cache-Control':'no-store','X-Frame-Options':'DENY'});return res.end('<!doctype html><meta charset="utf-8"><title>Isolated auth fixture</title><p id="state" data-phase="loading">loading</p><button id="login">Synthetic Google sign-in</button><button id="other">Synthetic other Google account</button><button id="logout">Synthetic sign out</button><script src="/help/fixture.js" defer></script>');}
 res.writeHead(404);res.end('fixture only');}
const one=http.createServer(handle),two=http.createServer(handle);one.listen(4197,'127.0.0.1',()=>two.listen(4198,'127.0.0.1',()=>console.log('READY')));
