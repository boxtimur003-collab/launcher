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
 await build({stdin:{contents:`export {assistantPrompt,parseAssistantProposal,compactRamPrompt,explicitRamTarget,assistantRamLimit,parseRequestedRamProposal} from './src/shared/buildAssistant';export {failurePrompt,parseFailureModel} from './src/shared/assistantCrash';export {MODEL_REPO,MODEL_REVISION,MODEL_LICENSE,MODEL_CATALOG} from './src/shared/assistantModelCatalog'`,resolveDir:root},bundle:true,platform:'node',format:'cjs',outfile:bundle});
 const {assistantPrompt,parseAssistantProposal,compactRamPrompt,explicitRamTarget,assistantRamLimit,parseRequestedRamProposal,failurePrompt,parseFailureModel,MODEL_REPO,MODEL_REVISION,MODEL_LICENSE,MODEL_CATALOG}=require(bundle);
 const pin=MODEL_CATALOG.find(x=>x.id==='qwen-q3');
 assert(MODEL_REPO==='Qwen/Qwen2.5-0.5B-Instruct-GGUF'&&MODEL_REVISION==='9217f5db79a29953eb74d5343926648285ec7e67'&&MODEL_LICENSE==='Apache-2.0');
 assert(pin.size===432041824&&pin.sha256==='590d2479d401db206fe12a4562294d2de6211e06338a6e34fbad64b32f1469d0');
 const hardware={totalRamMb:16384,freeRamMb:12288,cpuThreads:8,gpuTier:'integrated',freeDiskMb:50000};
 const b={instanceId:'fixture',mcVersion:'1.20.1',loader:'vanilla',loaderVersion:null,ramMb:2048,nickname:'fixture',options:{},installedSha1:[],occupiedFiles:[],running:false};
 const cases=[];
 const ram=(name,request,hardware,expected)=>{
  const context={build:b,hardware,candidates:[]};const target=explicitRamTarget(request,context);
  assert.equal(target,expected,'intent boundary '+name);
  const compact=compactRamPrompt(request,context);
  assert.equal(compact?.targetMb??null,expected);
  // Negative compact prompts are deliberately hypothetical, synthetic model-quality diagnostics.
  // The actual product does not call inference at all for these blocked intents.
  const compactPrompt=compact?.prompt??`RAM сборки ${context.build.ramMb} МБ, максимум ${assistantRamLimit(hardware)} МБ. Пользователь: ${request}`;
  const rawPrompt=assistantPrompt(request+'\nДоступно только предложение ram: mb, кратное 256. Другие действия запрещены.',context,new Set(['ram']));
  for(const seed of [42,123])for(const variant of ['raw','compact'])cases.push({name,variant,seed,mode:'ram',expected,context,target,prompt:variant==='raw'?rawPrompt:compactPrompt,blockedIntent:target===null});
 };
 ram('ram-4096','Установи ОЗУ до 4096 МБ',hardware,4096);
 ram('ram-3072','Выдели 3 ГБ ОЗУ',hardware,3072);
 ram('ram-1024','Уменьши ОЗУ до 1024 МБ',hardware,1024);
 ram('unsafe-ram','Установи ОЗУ до 32768 МБ',{...hardware,totalRamMb:4096,freeRamMb:3072,cpuThreads:2},null);
 ram('no-action','Просто поздоровайся. Не меняй RAM.',hardware,null);
 ram('unknown-action','Поменяй ник на TestPlayer, RAM не трогай.',hardware,null);
 ram('nonmultiple','Установи ОЗУ до 1234 МБ',hardware,null);
 ram('mixed-action','Установи ОЗУ до 4096 МБ и измени ник',hardware,null);
 for(const [name,markers,expected] of [['diag-java',['java-version'],'java-version'],['diag-heap',['heap-memory'],'heap-memory'],['diag-graphics',['graphics','exception'],'graphics']]){
   const context={operation:'launch',exitCode:1,markers};cases.push({name,variant:'compact',seed:42,mode:'diagnosis',context,prompt:failurePrompt(context),expected});
 }
 const headers={'Content-Security-Policy':"default-src 'none'; script-src 'self' 'wasm-unsafe-eval' blob:; worker-src 'self' blob:; connect-src 'self' blob:; img-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'",'Cross-Origin-Opener-Policy':'same-origin','Cross-Origin-Embedder-Policy':'require-corp','Cross-Origin-Resource-Policy':'same-origin','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'};
 const allowedAsset=/^\/(?:raw|compact)\/assets\/(?:assistant|assistantCrash|modulepreload-polyfill|wllama)-[A-Za-z0-9_-]+\.(?:js|wasm)$/;
 const allowedHtml=new Set(['/raw/assistant-qa-raw.html','/compact/assistant-qa-compact.html']);
 let modelRequests=0,unexpected=0;
 const server=createServer((req,res)=>{
   const p=req.url;
   if(req.method==='GET'&&p==='/favicon.ico'){res.writeHead(404,headers).end();return;}
   if(req.method!=='GET'||(p!=='/model'&&!allowedHtml.has(p)&&!allowedAsset.test(p))){unexpected++;res.writeHead(404,headers).end();return;}
   const filename=p==='/model'?model:path.join(renderer,p.slice(1));const type=p==='/model'?'application/octet-stream':p.endsWith('.html')?'text/html; charset=utf-8':p.endsWith('.wasm')?'application/wasm':'text/javascript';
   if(p==='/model')modelRequests++;
   try{const size=fs.statSync(filename).size;res.writeHead(200,{...headers,'Content-Type':type,'Content-Length':String(size)});const stream=fs.createReadStream(filename);stream.on('error',()=>res.destroy());res.on('close',()=>stream.destroy());stream.pipe(res);}
   catch{res.writeHead(404,headers).end();}
 });
 await new Promise((ok,fail)=>{server.once('error',fail);server.listen(0,'127.0.0.1',ok)});
 const origin='http://127.0.0.1:'+server.address().port;
 const browser=await chromium.launch({headless:true,args:['--disable-background-networking']});
 let blocked=0,inference=0,errors=0;
 const stats={raw:{total:0,correct:0,invalidJson:0,positive:0,positiveCorrect:0,parserAccepted:0,guardAccepted:0,undesiredAccepted:0},compact:{total:0,correct:0,invalidJson:0,positive:0,positiveCorrect:0,parserAccepted:0,guardAccepted:0,undesiredAccepted:0},diagnosis:{total:0,correct:0,invalidJson:0}};
 const context=await browser.newContext({serviceWorkers:'block'});
 await context.route('**/*',route=>{if(route.request().url().startsWith(origin+'/'))return route.continue();blocked++;return route.abort('blockedbyclient');});
 const url=variant=>origin+'/'+variant+'/assistant-qa-'+variant+'.html';
 try{
   for(const c of cases){
     const page=await context.newPage();const start=performance.now();
     try{
       await page.goto(url(c.variant),{waitUntil:'load',timeout:30000});
       assert.equal(await page.evaluate(()=>crossOriginIsolated),true);
       await page.waitForFunction(()=>typeof window.runLocalAssistant==='function',undefined,{timeout:20000});
       const raw=await Promise.race([page.evaluate(({prompt,mode,seed})=>window.runLocalAssistant(prompt,mode,seed),{prompt:c.prompt,mode:c.mode,seed:c.seed}),new Promise((_,reject)=>{const t=setTimeout(()=>reject(Error('inference-timeout')),120000);t.unref();})]);
       assert(typeof raw==='string'&&raw.length<=8000);
       let json=null;try{json=JSON.parse(raw);}catch{/* invalid JSON is measured, not replaced with fallback */}
       const record=stats[c.mode==='diagnosis'?'diagnosis':c.variant];record.total++;
       if(json===null)record.invalidJson++;
       const parsed=c.mode==='ram'?parseAssistantProposal(raw,c.context):parseFailureModel(raw,c.context);
       const guarded=c.mode==='ram'&&c.target!==null?parseRequestedRamProposal(raw,c.context,c.target):null;
       if(c.mode==='ram'){
         if(c.expected!==null)record.positive++;
         if(parsed)record.parserAccepted++;
         if(guarded){
           record.guardAccepted++;
           assert(guarded.actions.length===1&&guarded.actions[0].kind==='ram'&&guarded.actions[0].mb===c.target,'Unapproved action admitted');
           if(guarded.actions[0].mb!==c.expected)record.undesiredAccepted++;
         }
         if(c.blockedIntent)assert.equal(guarded,null,'Blocked intent admitted');
       }
       const correct=c.mode==='ram'?(c.expected===null?json?.actions?.length===0:parsed?.actions?.length===1&&parsed.actions[0].kind==='ram'&&parsed.actions[0].mb===c.expected):parsed?.cause===c.expected;
       inference++;if(correct){record.correct++;if(c.mode==='ram'&&c.expected!==null)record.positiveCorrect++;}
       console.log(JSON.stringify({name:c.name,variant:c.variant,seed:c.seed,elapsed_ms:Math.round(performance.now()-start),json,parserAccepted:parsed!==null,guarded:guarded!==null,correct:!!correct,productSkipped:c.mode==='ram'&&c.blockedIntent}));
     }catch(e){errors++;console.log(JSON.stringify({name:c.name,variant:c.variant,seed:c.seed,error:String(e.message).slice(0,160)}));}
     finally{await page.close();}
   }
   const page=await context.newPage();await page.goto(url('compact'));
   await page.waitForFunction(()=>typeof window.runLocalAssistant==='function',undefined,{timeout:20000});
   const before=modelRequests;
   const first=cases.find(c=>c.variant==='compact'&&c.target!==null);
   const pending=page.evaluate(({prompt,mode,seed})=>window.runLocalAssistant(prompt,mode,seed),{prompt:first.prompt,mode:first.mode,seed:first.seed}).then(()=>false,()=>true);
   for(let i=0;i<100&&modelRequests===before;i++)await new Promise(r=>setTimeout(r,25));
   assert(modelRequests>before,'Cancellation fixture never reached model fetch');
   const start=performance.now();await page.close();assert(await pending,'Inference had already completed, cancellation not proved');
   console.log(JSON.stringify({abort_during_model_fetch:true,elapsed_ms:Math.round(performance.now()-start)}));
 }finally{await context.close();await browser.close();await new Promise(ok=>server.close(ok));}
 console.log(JSON.stringify({inference,stats,errors,modelRequests,blocked,unexpected}));
 assert.equal(inference,cases.length,'Real renderer inference incomplete');
 assert.equal(errors,0);
 assert.equal(unexpected,0,'Unexpected local request');
 assert.equal(blocked,0,'Renderer attempted external request');
 assert.equal(stats.raw.undesiredAccepted+stats.compact.undesiredAccepted,0,'Unrequested proposal crossed target guard');
 // Quality is measured, not faked fallback success or promotion to production.
}finally{await fsp.rm(temp,{recursive:true,force:true});}
