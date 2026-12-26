import { test } from 'node:test';
import assert from 'node:assert/strict';
import {TEMP_OWNER_DIAGNOSTIC_ENABLED,TEMP_PERMIT_ID,TEMP_PERMIT_EXPIRES_AT,DIAGNOSTIC_ORIGIN,DIAGNOSTIC_PATH,DIAGNOSTIC_SW_PROTOCOL,isExactGuidanceRoute} from '../../src/owner-self-diagnostic/routePolicy';
import {checkTemporaryPermit,checkTemporaryPermitFixture} from '../../src/owner-self-diagnostic/temporaryPermit';
import {ENABLE_OWNER_SELF_DIAGNOSTIC,runOwnerSelfDiagnostic} from '../../src/owner-self-diagnostic/ownerSelfDiagnostic';
import type {Auth} from 'firebase/auth';
const ID='a'.repeat(32),NONCE='11111111-2222-3333-4444-555555555555';
const URL=DIAGNOSTIC_ORIGIN+DIAGNOSTIC_PATH+'permit.json?fresh='+NONCE;
function fixture(){
 let now=Date.now(),controller:object|null={},activated=true,focused=true,ack:unknown={protocol:DIAGNOSTIC_SW_PROTOCOL},calls=0,acks=0,mode='normal',expiresAt=now+60000;
 let marker:unknown={v:1,enabled:true,id:ID,expiresAt},headers:Record<string,string>={'Content-Type':'application/json','Cache-Control':'no-store'};
 const external=new AbortController();
 const ports={id:ID,expiresAt,now:()=>now,focused:()=>focused,swCurrent:()=>controller,swActivated:()=>activated,nonce:()=>NONCE,
  acknowledge:async(c:object)=>{acks++;assert.equal(c,controller);return ack;},
  fetchImpl:async(input:RequestInfo|URL,init?:RequestInit)=>{
   calls++;assert.equal(input,URL);assert.equal(init?.method,'GET');assert.equal(init?.credentials,'omit');assert.equal(init?.cache,'no-store');assert.equal(init?.redirect,'error');assert.equal(init?.referrerPolicy,'no-referrer');assert.equal(init?.body,undefined);
   if(mode==='offline')throw Error('offline');
   const r=new Response(typeof marker==='string'?marker:JSON.stringify(marker),{status:mode==='missing'?404:200,headers});
   Object.defineProperty(r,'url',{value:mode==='wrong-url'?'https://other.invalid/':URL});Object.defineProperty(r,'redirected',{value:mode==='redirect'});return r;
  }};
 return {run:()=>checkTemporaryPermitFixture(ports,external.signal),ports,external,counts:()=>({calls,acks}),setMode:(v:string)=>{mode=v;},setAck:(v:unknown)=>{ack=v;},setController:(v:object|null)=>{controller=v;},setActivated:(v:boolean)=>{activated=v;},setFocused:(v:boolean)=>{focused=v;},setMarker:(v:unknown)=>{marker=v;},setHeaders:(v:Record<string,string>)=>{headers=v;},advance:(ms:number)=>{now+=ms;}};
}
test('both production gates false, null permit, no Auth or browser access; exact top-level route only',async()=>{
 assert.equal(TEMP_OWNER_DIAGNOSTIC_ENABLED,false);assert.equal(ENABLE_OWNER_SELF_DIAGNOSTIC,false);assert.equal(TEMP_PERMIT_ID,null);assert.equal(TEMP_PERMIT_EXPIRES_AT,null);
 assert.equal(await checkTemporaryPermit(new AbortController().signal),false);
 const auth=new Proxy({}, {get(){throw Error('must not access Auth');}}) as Auth;
 assert.equal((await runOwnerSelfDiagnostic(auth,{} as MouseEvent)).completed,false);
 assert.equal(isExactGuidanceRoute(DIAGNOSTIC_ORIGIN+DIAGNOSTIC_PATH,true,true),true);
 for(const bad of [DIAGNOSTIC_ORIGIN+DIAGNOSTIC_PATH+'?uid=synthetic',DIAGNOSTIC_ORIGIN+DIAGNOSTIC_PATH+'#token','file:///owner-self-diagnostic/','https://timurcall.web.app.evil.invalid/owner-self-diagnostic/'])assert.equal(isExactGuidanceRoute(bad,true,true),false);
});
test('fresh permit exact SW and HTTPS only; missing/offline withdrawal denies subsequent click',async()=>{
 const f=fixture();assert.equal(await f.run(),true);assert.deepEqual(f.counts(),{calls:1,acks:1});
 f.setMode('missing');assert.equal(await f.run(),false);f.setMode('offline');assert.equal(await f.run(),false);
 f.setMode('normal');f.setAck(null);assert.equal(await f.run(),false);assert.equal(f.counts().calls,3); // old SW never reaches fetch
 f.setController(null);assert.equal(await f.run(),false);
 const b=fixture();b.setActivated(false);assert.equal(await b.run(),false);assert.deepEqual(b.counts(),{calls:0,acks:0});
 const c=fixture();c.ports.acknowledge=async()=>{c.setActivated(false);return {protocol:DIAGNOSTIC_SW_PROTOCOL};};assert.equal(await c.run(),false);assert.equal(c.counts().calls,0);
});
test('permit disabled, wrong version/id/expiry, ambiguous/large JSON, cache or endpoint mismatch deny',async()=>{
 for(const marker of [{v:1,enabled:false,id:ID,expiresAt:Date.now()+60000},{v:1,enabled:true,id:'b'.repeat(32),expiresAt:Date.now()+60000},'{"v":1,"enabled":false,"enabled":true,"id":"x","expiresAt":1}','x'.repeat(513)]){
  const f=fixture();f.setMarker(marker);assert.equal(await f.run(),false);
 }
 for(const mode of ['redirect','wrong-url']){const f=fixture();f.setMode(mode);assert.equal(await f.run(),false);}
 const f=fixture();f.setHeaders({'Content-Type':'application/json','Cache-Control':'max-age=3600'});assert.equal(await f.run(),false);
 const expired=fixture();expired.advance(60001);assert.equal(await expired.run(),false);assert.equal(expired.counts().calls,0);
 const long=fixture();long.ports.expiresAt+=16*60*1000;assert.equal(await long.run(),false);assert.equal(long.counts().calls,0);
});
test('controller replacement/focus loss/abort while acknowledgment or permit pending fail closed',async()=>{
 const f=fixture();f.ports.acknowledge=async()=>{f.setController({});return {protocol:DIAGNOSTIC_SW_PROTOCOL};};assert.equal(await f.run(),false);assert.equal(f.counts().calls,0);
 const g=fixture();g.ports.acknowledge=async()=>{g.setFocused(false);return {protocol:DIAGNOSTIC_SW_PROTOCOL};};assert.equal(await g.run(),false);assert.equal(g.counts().calls,0);
 const h=fixture();h.ports.fetchImpl=async()=>new Promise(()=>undefined);const pending=h.run();setTimeout(()=>h.external.abort(),20);assert.equal(await pending,false);
});
test('actual temporary page default SSR disabled; SDK import trapped and no diagnostic button/session',async t=>{
 const esbuild=await import('esbuild'),fs=await import('node:fs'),path=await import('node:path'),os=await import('node:os');
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'timor-temp-diagnostic-ssr-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const file=path.join(dir,'entry.cjs');
 await esbuild.build({entryPoints:[path.resolve('src/owner-self-diagnostic/main.tsx')],bundle:true,platform:'node',format:'cjs',outfile:file,loader:{'.css':'empty'},plugins:[{name:'synthetic-ssr',setup(build){
  build.onResolve({filter:/^react-dom\/client$/},()=>({path:'dom',namespace:'synthetic-ssr'}));
  build.onResolve({filter:/^\.\/auth$/},()=>({path:'auth-trap',namespace:'synthetic-ssr'}));
  build.onLoad({filter:/.*/,namespace:'synthetic-ssr'},args=>({loader:'js',resolveDir:process.cwd(),contents:args.path==='dom'?"import {renderToStaticMarkup} from 'react-dom/server';export function createRoot(){return {render(element){globalThis.__tempDiagnosticMarkup=renderToStaticMarkup(element);}}}":"throw Error('must not initialize actual Auth');"}));
 }}]});
 const globals=globalThis as unknown as {document?:unknown;__tempDiagnosticMarkup?:string},old=globals.document;
 globals.document={getElementById:()=>({})};
 try{
  require(file);const html=globals.__tempDiagnosticMarkup??'';
  assert.match(html,/Временная диагностика отключена\./);assert.doesNotMatch(html,/Открыть проверку существующего входа|Проверить текущий вход<\/button/);
 }finally{if(old===undefined)delete globals.document;else globals.document=old;delete globals.__tempDiagnosticMarkup;}
});
