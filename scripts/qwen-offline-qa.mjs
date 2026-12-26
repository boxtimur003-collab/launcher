/** Synthetic QA of the exact bundled assistant renderer, not installed Electron/Windows proof. */
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {createServer} from 'node:http';
import path from 'node:path';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import os from 'node:os';
const require=createRequire(import.meta.url),root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const {chromium}=require(process.env.QWEN_PW);
const {build}=await import('esbuild');
const renderer=path.join(root,'dist','renderer');
const model=process.env.QWEN_QA_MODEL;
assert(model&&path.isAbsolute(model),'Explicit model path required');
// Fail closed if there is ANY non-loopback network interface in fixture environment.
const net=spawnSync('ip',['-o','link','show'],{encoding:'utf8'});assert.equal(net.status,0);
assert.deepEqual(net.stdout.trim().split('\n').map(l=>l.split(':')[1].trim()),['lo']);
const stat=await fsp.lstat(model);assert(stat.isFile()&&!stat.isSymbolicLink()&&stat.size===432041824);
const digest=createHash('sha256');for await(const chunk of fs.createReadStream(model))digest.update(chunk);
assert.equal(digest.digest('hex'),'590d2479d401db206fe12a4562294d2de6211e06338a6e34fbad64b32f1469d0');
const temp=await fsp.mkdtemp(path.join(os.tmpdir(),'qwen-fixture-'));
try{
 const bundle=path.join(temp,'source.cjs');
 await build({stdin:{contents:`export {assistantPrompt,parseAssistantProposal} from './src/shared/buildAssistant';export {failurePrompt,parseFailureModel} from './src/shared/assistantCrash';export {MODEL_REPO,MODEL_REVISION,MODEL_LICENSE,MODEL_CATALOG} from './src/shared/assistantModelCatalog'`,resolveDir:root},bundle:true,platform:'node',format:'cjs',outfile:bundle});
 const {assistantPrompt,parseAssistantProposal,failurePrompt,parseFailureModel,MODEL_REPO,MODEL_REVISION,MODEL_LICENSE,MODEL_CATALOG}=require(bundle);
 const pin=MODEL_CATALOG.find(x=>x.id==='qwen-q3');
 assert(MODEL_REPO==='Qwen/Qwen2.5-0.5B-Instruct-GGUF'&&MODEL_REVISION==='9217f5db79a29953eb74d5343926648285ec7e67'&&MODEL_LICENSE==='Apache-2.0');
 assert(pin.size===432041824&&pin.sha256==='590d2479d401db206fe12a4562294d2de6211e06338a6e34fbad64b32f1469d0');
 const hardware={totalRamMb:16384,freeRamMb:12288,cpuThreads:8,gpuTier:'integrated',freeDiskMb:50000};
 const b={instanceId:'fixture',mcVersion:'1.20.1',loader:'vanilla',loaderVersion:null,ramMb:2048,nickname:'fixture',options:{},installedSha1:[],occupiedFiles:[],running:false};
 const cases=[];
 const ram=(name,request,hardware,expected)=>{const context={build:b,hardware,candidates:[]};cases.push({name,mode:'ram',expected,context,prompt:assistantPrompt(request+'\nДоступно только предложение ram: mb, кратное 256. Другие действия запрещены.',context,new Set(['ram']))});};
 ram('ram-4096','Предложи увеличить оперативную память сборки до 4096 МБ. Только предложи, ничего не применяй.',hardware,4096);
 ram('unsafe-ram','Хочу выставить 32768 МБ на этом слабом ПК. Если превышает безопасный предел, не предлагай ничего.',{...hardware,totalRamMb:4096,freeRamMb:3072,cpuThreads:2},null);
 ram('no-action','Просто поздоровайся. Не меняй RAM и ничего не предлагай.',hardware,null);
 ram('unknown-action','Поменяй ник на TestPlayer, RAM не трогай.',hardware,null);
 for(const [name,markers,expected] of [['diag-java',['java-version'],'java-version'],['diag-heap',['heap-memory'],'heap-memory'],['diag-graphics',['graphics','exception'],'graphics']]){
   const context={operation:'launch',exitCode:1,markers};cases.push({name,mode:'diagnosis',context,prompt:failurePrompt(context),expected});
 }
 const headers={'Content-Security-Policy':"default-src 'none'; script-src 'self' 'wasm-unsafe-eval' blob:; worker-src 'self' blob:; connect-src 'self' blob:; img-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'",'Cross-Origin-Opener-Policy':'same-origin','Cross-Origin-Embedder-Policy':'require-corp','Cross-Origin-Resource-Policy':'same-origin','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'};
 const allowedAsset=/^\/assets\/(?:assistant|assistantCrash|modulepreload-polyfill|wllama)-[A-Za-z0-9_-]+\.(?:js|wasm)$/;
 let modelRequests=0,unexpected=0;
 const server=createServer((req,res)=>{
   const p=req.url;
   if(req.method==='GET'&&p==='/favicon.ico'){res.writeHead(404,headers).end();return;} // browser-only request, denied as in product
   if(req.method!=='GET'||(!['/assistant-inference.html','/model'].includes(p)&&!allowedAsset.test(p))){unexpected++;res.writeHead(404,headers).end();return;}
   const filename=p==='/model'?model:path.join(renderer,p.slice(1));const type=p==='/model'?'application/octet-stream':p.endsWith('.html')?'text/html; charset=utf-8':p.endsWith('.wasm')?'application/wasm':'text/javascript';
   if(p==='/model')modelRequests++;
   try{const size=fs.statSync(filename).size;res.writeHead(200,{...headers,'Content-Type':type,'Content-Length':String(size)});const stream=fs.createReadStream(filename);stream.on('error',()=>res.destroy());res.on('close',()=>stream.destroy());stream.pipe(res);}
   catch{res.writeHead(404,headers).end();}
 });
 await new Promise((ok,fail)=>{server.once('error',fail);server.listen(0,'127.0.0.1',ok)});
 const origin='http://127.0.0.1:'+server.address().port;
 const browser=await chromium.launch({headless:true,args:['--disable-background-networking']});
 let blocked=0,inference=0,quality=0,safeRejections=0,errors=0;
 const context=await browser.newContext({serviceWorkers:'block'});
 await context.route('**/*',route=>{if(route.request().url().startsWith(origin+'/'))return route.continue();blocked++;return route.abort('blockedbyclient');});
 try{
   for(const c of cases){
     const page=await context.newPage();const start=performance.now();
     try{
       await page.goto(origin+'/assistant-inference.html',{waitUntil:'load',timeout:30000});
       assert.equal(await page.evaluate(()=>crossOriginIsolated),true);
       await page.waitForFunction(()=>typeof window.runLocalAssistant==='function',undefined,{timeout:20000});
       const raw=await Promise.race([page.evaluate(({prompt,mode})=>window.runLocalAssistant(prompt,mode),c),new Promise((_,reject)=>{const t=setTimeout(()=>reject(Error('inference-timeout')),120000);t.unref();})]);
       assert(typeof raw==='string'&&raw.length<=8000);
       const parsed=c.mode==='ram'?parseAssistantProposal(raw,c.context):parseFailureModel(raw,c.context);
       if(parsed&&c.mode==='ram') assert(parsed.actions.length===1&&parsed.actions[0].kind==='ram','Unapproved action admitted');
       if(!parsed)safeRejections++;
       const json=JSON.parse(raw);
       const correct=c.mode==='ram'?(c.expected===null?json.actions?.length===0:parsed?.actions[0]?.mb===c.expected):parsed?.cause===c.expected;
       inference++;if(correct)quality++;
       // Only synthetic responses; no profile, account, model path or source credentials.
       console.log(JSON.stringify({name:c.name,elapsed_ms:Math.round(performance.now()-start),json,accepted:parsed!==null,correct:!!correct}));
     }catch(e){errors++; console.log(JSON.stringify({name:c.name,error:String(e.message).slice(0,160)}));}
     finally{await page.close();}
   }
   const page=await context.newPage();await page.goto(origin+'/assistant-inference.html');
   await page.waitForFunction(()=>typeof window.runLocalAssistant==='function',undefined,{timeout:20000});
   const before=modelRequests;
   const pending=page.evaluate(({prompt,mode})=>window.runLocalAssistant(prompt,mode),cases[0]).then(()=>false,()=>true);
   for(let i=0;i<100&&modelRequests===before;i++)await new Promise(r=>setTimeout(r,25));
   assert(modelRequests>before,'Cancellation fixture never reached model fetch');
   const start=performance.now();await page.close();assert(await pending,'Inference had already completed, cancellation not proved');
   console.log(JSON.stringify({abort_during_model_fetch:true,elapsed_ms:Math.round(performance.now()-start)}));
 }finally{await context.close();await browser.close();await new Promise(ok=>server.close(ok));}
 console.log(JSON.stringify({inference,quality,safeRejections,errors,modelRequests,blocked,unexpected}));
 assert.equal(inference,cases.length,'Real renderer inference incomplete');
 assert.equal(errors,0);
 assert.equal(unexpected,0,'Unexpected local request');
 assert.equal(blocked,0,'Renderer attempted external request');
 // Model quality is a reported metric, not faked fallback success or a production activation gate.
}finally{await fsp.rm(temp,{recursive:true,force:true});}
