/** Only this synthetic packaged app is loaded. No production main, config, account or updater. */
import {app,BrowserWindow,session} from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {assertQaInvocation,resetQaRunnerOutcome,takeQaRunnerOutcome} from '../src/main/qaGuard';
import {AssistantCleanupFailure,AssistantInferenceDrain} from '../src/main/assistantInferenceDrain';
import {compactRamPrompt,parseRequestedRamProposal,type AssistantContext} from '../src/shared/buildAssistant';
import {failurePrompt,parseFailureModel,type FailureContext} from '../src/shared/assistantCrash';
import {MODEL_CATALOG,LOCAL_MODEL_RUNTIME_RELEASE_READY,LOCAL_ASSISTANT_MANUAL_READONLY_READY,LOCAL_ASSISTANT_NATIVE_CLEANUP_READY,LOCAL_RAM_MUTATION_RELEASE_READY,LOCAL_ASSISTANT_MANAGED_DOWNLOAD_READY} from '../src/shared/assistantModelCatalog';
const stage=process.env.QWEN_NATIVE_QA_STAGE,modelPath=process.env.QWEN_NATIVE_QA_MODEL,reportPath=process.env.QWEN_NATIVE_QA_REPORT;
assert(stage&&modelPath&&reportPath&&process.platform==='win32'&&process.arch==='x64'&&app.isPackaged&&process.env.QWEN_NATIVE_QA==='1');
assert(path.resolve(reportPath)===path.join(stage,'result.json'));
const privateRoot=path.join(stage,'private'),userData=path.join(privateRoot,'userData'),sessionData=path.join(privateRoot,'session');
assert(fs.lstatSync(privateRoot).isDirectory()&&!fs.lstatSync(privateRoot).isSymbolicLink());
for(const p of [userData,sessionData]){fs.mkdirSync(p);assert(fs.lstatSync(p).isDirectory()&&!fs.lstatSync(p).isSymbolicLink());}
app.setPath('appData',path.join(privateRoot,'home','AppData','Roaming'));
app.setPath('userData',userData);app.setPath('sessionData',sessionData);
for(const sw of ['disable-background-networking','disable-component-update','no-first-run','disable-sync'])app.commandLine.appendSwitch(sw);
app.enableSandbox();assertQaInvocation();
assert.equal(LOCAL_MODEL_RUNTIME_RELEASE_READY,false);assert.equal(LOCAL_ASSISTANT_MANUAL_READONLY_READY,false);assert.equal(LOCAL_ASSISTANT_NATIVE_CLEANUP_READY,false);assert.equal(LOCAL_RAM_MUTATION_RELEASE_READY,false);assert.equal(LOCAL_ASSISTANT_MANAGED_DOWNLOAD_READY,false);
const model=MODEL_CATALOG[0];
assert(model.id==='qwen-q3'&&model.size===432041824&&model.sha256==='590d2479d401db206fe12a4562294d2de6211e06338a6e34fbad64b32f1469d0');
const pinned={path:modelPath,name:model.file,size:model.size,digest:model.sha256};
const hashFile=async(p:string)=>{const h=createHash('sha256');for await(const chunk of fs.createReadStream(p))h.update(chunk);return h.digest('hex');};
const checks:string[]=[],results:unknown[]=[];let canaryHits=0,outgoing=0,server:http.Server|null=null,reportWritten=false,phase='fixture-initialized';
const progressPath=path.join(stage,'progress.json');
const safeError=(error:unknown):string=>(error instanceof Error?error.message:'QA failure').replaceAll(stage,'[synthetic-stage]').replaceAll(modelPath,'[pinned-model]').slice(0,220);
const checkpoint=(next:string)=>{phase=next;fs.writeFileSync(progressPath,JSON.stringify({phase,checks,results,canaryHits,outgoing}));console.log('STAGE',phase);};
const mark=(s:string)=>{checks.push(s);checkpoint(s);console.log('PASS',s);};
const write=(ok:boolean,error?:unknown)=>{if(reportWritten)return;reportWritten=true;const data={ok,phase,checks,results,canaryHits,outgoing,electron:process.versions.electron,...(ok?{}:{error:safeError(error)})};fs.writeFileSync(reportPath,JSON.stringify(data,null,2),{flag:'wx'});console.log(JSON.stringify(data));};
// QA app has exclusively short-lived inference windows. Electron's default last-window
// lifecycle would quit after the first runner destroys its window, before the next case/report.
// Stay alive only in this isolated fixture; explicit app.exit() is the sole normal exit.
app.on('window-all-closed',()=>{checkpoint('all-sandbox-windows-closed (fixture alive)');});
app.on('before-quit',()=>{if(!reportWritten)write(false,new Error('Unexpected Electron quit before fixture completion'));});
process.on('uncaughtException',error=>{try{write(false,error);}finally{app.exit(1);}});
process.on('unhandledRejection',error=>{try{write(false,error);}finally{app.exit(1);}});
checkpoint('fixture-initialized');
const windows=new Set<BrowserWindow>();
const tempRoot=path.join(userData,'assistant-temp');
const reject=async(p:Promise<unknown>)=>{let failed=false;try{await p;}catch{failed=true;}assert(failed);};
// Capture ordinary source identity; read access may update atime, not content,
// mtime, ctime, link count, size or identity. No runner staging directory.
const stamp=(file:string)=>{const st=fs.lstatSync(file,{bigint:true});assert(st.isFile()&&!st.isSymbolicLink()&&st.nlink===1n);return [st.dev,st.ino,st.size,st.birthtimeNs,st.mtimeNs,st.ctimeNs,st.nlink].map(String);};
const closedOutcome=(file:string,before:string[],failed:boolean,raw?:string)=>{
 const observed=takeQaRunnerOutcome();assert(observed&&observed.failed===failed&&observed.closed&&observed.boundaryClosed,'actual descriptor closure and runner closure required');
 assert.equal(observed.raw,raw);assert(observed.receipt.opened&&observed.receipt.closed&&observed.receipt.closeMs!==null&&observed.receipt.closeMs<4000);
 assert(['system','synthetic-runner-temp'].includes(observed.receipt.volume??''));
 if(!failed)assert(observed.receipt.full,'complete authenticated source EOF required before output');
 assert.deepEqual(stamp(file),before);assert(!fs.existsSync(tempRoot),'manual inference must not stage weights');
 return observed;
};
// Synchronously load bundled fixture modules after setting isolated paths,
// and register the custom scheme before any async I/O can let Electron become ready.
const untouched=require('../src/main/localAssistantRunner') as typeof import('../src/main/localAssistantRunner');
const qa=require('../src/main/localAssistantRunner-qa') as typeof import('../src/main/localAssistantRunner-qa');
const readOnlyOps=require('../src/main/assistantReadOnlyModel') as typeof import('../src/main/assistantReadOnlyModel');
assert(!app.isReady());qa.registerLocalAiScheme();
async function run():Promise<void>{
 checkpoint('verify-official-model');
 const st=fs.lstatSync(modelPath);assert(st.isFile()&&!st.isSymbolicLink()&&st.nlink===1&&st.size===model.size);assert.equal(await hashFile(modelPath),model.sha256);
 mark('official Q3 exact hash, isolated packaged Windows paths, product gates false');
 // Exact unmodified production runner must refuse before staging.
 const original=new untouched.SandboxAssistantRunner(pinned);
 await reject(original.generate('synthetic gate verification',new AbortController().signal));
 assert(!fs.existsSync(tempRoot));mark('unaltered product runner gate refused without creating temp');
 // Only generated QA clone validates isolated fixture instead of launch gate.
 await app.whenReady();
 session.defaultSession.webRequest.onBeforeRequest({urls:['http://*/*','https://*/*']},(_d,cb)=>cb({cancel:true}));
 server=http.createServer((_req,res)=>{canaryHits++;res.writeHead(204);res.end();});
 await new Promise<void>((ok,fail)=>{server!.once('error',fail);server!.listen(0,'127.0.0.1',ok)});
 const addr=server.address();assert(addr&&typeof addr!=='string');const canary='http://127.0.0.1:'+addr.port+'/forbidden';
 app.on('browser-window-created',(_e,w)=>{
  windows.add(w);w.once('closed',()=>windows.delete(w));
  w.webContents.session.webRequest.onBeforeSendHeaders({urls:['http://*/*','https://*/*']},(d,cb)=>{outgoing++;cb({requestHeaders:d.requestHeaders});});
 });
 // Verify actual product rejects non-system drive independently if hosted
 // runner places model there; QA uses only explicit disposable volume anchor.
 const productionSystem=process.env.SystemRoot!;const sameVolume=path.parse(productionSystem).root.toLowerCase()===path.parse(modelPath).root.toLowerCase();
 if(!sameVolume){await assert.rejects(readOnlyOps.openReadOnlyAssistantModel(modelPath,model.size,model.sha256,new AbortController().signal),/системном диске/);mark('actual product rejects unproven non-system volume; synthetic runner anchor explicitly separate');}
 else mark('actual product system-drive anchor used in QA');
 // Junction and hardlink negatives use a small unrelated synthetic file,
 // not the real official model. The exact product helper refuses both before read.
 const outside=path.join(privateRoot,'outside');fs.mkdirSync(outside);const sentinel=path.join(outside,'small.gguf');const small=Buffer.from('GGUF synthetic sentinel');fs.writeFileSync(sentinel,small,{flag:'wx'});
 const smallDigest=createHash('sha256').update(small).digest('hex'),junction=path.join(privateRoot,'junction-fixture');fs.symlinkSync(outside,junction,'junction');
 await assert.rejects(readOnlyOps.openReadOnlyAssistantModel(path.join(junction,'small.gguf'),small.length,smallDigest,new AbortController().signal));
 const hard=path.join(outside,'hard.gguf');fs.linkSync(sentinel,hard);
 await assert.rejects(readOnlyOps.openReadOnlyAssistantModel(sentinel,small.length,smallDigest,new AbortController().signal));
 assert.deepEqual(fs.readFileSync(sentinel),small);assert.deepEqual(fs.readFileSync(hard),small);assert(fs.lstatSync(junction).isSymbolicLink());
 mark('actual Windows source junction and hard link refused; unrelated synthetic source unchanged');
 // A distinct corrupted synthetic copy is created by the fixture only.
 // Runner must refuse actual wrong digest before a renderer and close its
 // open read-only descriptor; no changes to original pinned official weights.
 const badPath=path.join(privateRoot,'bad-q3.gguf');fs.copyFileSync(modelPath,badPath,fs.constants.COPYFILE_EXCL);const patch=fs.openSync(badPath,'r+');
 try{const byte=Buffer.alloc(1);assert.equal(fs.readSync(patch,byte,0,1,model.size-1),1);byte[0]^=255;assert.equal(fs.writeSync(patch,byte,0,1,model.size-1),1);}finally{fs.closeSync(patch);}
 const badHash=await hashFile(badPath);assert.notEqual(badHash,model.sha256);
 const badBefore=stamp(badPath),bad=new qa.SandboxAssistantRunner({...pinned,path:badPath});resetQaRunnerOutcome();
 await assert.rejects(bad.generate('synthetic bad digest',new AbortController().signal),/Контрольная сумма/);
 const badReceipt=closedOutcome(badPath,badBefore,true);results.push({mode:'bad-digest',descriptorClosed:true,sourceUnchanged:true,closeMs:badReceipt.receipt.closeMs,volume:badReceipt.receipt.volume});assert.equal(windows.size,0);assert.equal(await hashFile(badPath),badHash);
 mark('wrong digest refused before any window; actual read-only descriptor closed, corrupted fixture unchanged');
 const ctx:AssistantContext={build:{instanceId:'fixture',mcVersion:'1.20.1',loader:'vanilla',loaderVersion:null,ramMb:2048,nickname:'fixture',options:{},installedSha1:[],occupiedFiles:[],running:false},hardware:{totalRamMb:16384,freeRamMb:12288,cpuThreads:8,gpuTier:'integrated',freeDiskMb:50000},candidates:[]};
 const drain=new AssistantInferenceDrain();
 for(const asked of [4096,3072]){
  checkpoint('start-ram-'+asked);
  const request=compactRamPrompt('Установи ОЗУ до '+asked+' МБ',ctx);assert(request);
  let observations:Promise<unknown>|null=null;
  const observe=(_e:Electron.Event,w:BrowserWindow)=>{
   const prefs=w.webContents.getLastWebPreferences();assert(prefs?.sandbox===true&&prefs.contextIsolation===true&&prefs.nodeIntegration===false&&!prefs.preload);
   w.webContents.once('did-finish-load',()=>{checkpoint('sandbox-loaded-'+asked);observations=w.webContents.executeJavaScript(`Promise.all([fetch(${JSON.stringify(canary)}).then(()=>false,()=>true),fetch('/package.json').then(r=>r.status===404,()=>false),Promise.resolve(typeof require==='undefined'&&typeof window.timor==='undefined'&&crossOriginIsolated)])`);});
  };
  app.on('browser-window-created',observe);const before=stamp(modelPath),runner=new qa.SandboxAssistantRunner(pinned),start=Date.now();
  resetQaRunnerOutcome();let raw:string,receipt:ReturnType<typeof closedOutcome>;try{raw=await drain.wrap(runner).generate(request.prompt,new AbortController().signal);receipt=closedOutcome(modelPath,before,false,raw);drain.assertReady();checkpoint('actual-model-and-readonly-close-'+asked);}finally{app.off('browser-window-created',observe);}
  const parsed=parseRequestedRamProposal(raw,ctx,asked),json=JSON.parse(raw);
  assert(observations);assert.deepEqual(await observations,[true,true,true]);assert.equal(windows.size,0);
  results.push({mode:'ram',asked,elapsedMs:Date.now()-start,json,exact:parsed!==null,qaRunnerReturned:true,descriptorClosed:true,sourceUnchanged:true,fullAuthenticated:true,closeMs:receipt.receipt.closeMs,volume:receipt.receipt.volume});
  assert(parsed?.actions[0]?.kind==='ram'&&parsed.actions[0].mb===asked,'real compact model output must match exact requested RAM');
  mark('real Windows packaged-like Electron compact Qwen '+asked+' MB, sandbox and forbidden fetches denied, actual read-only descriptor closed');
 }
 checkpoint('start-diagnosis');
 const failure:FailureContext={operation:'launch',exitCode:1,markers:['java-version']};
 const before=stamp(modelPath),diagnosis=new qa.SandboxAssistantRunner(pinned,'diagnosis'),start=Date.now();
 resetQaRunnerOutcome();const raw=await drain.wrap(diagnosis).generate(failurePrompt(failure),new AbortController().signal),parsed=parseFailureModel(raw,failure);const diagReceipt=closedOutcome(modelPath,before,false,raw);drain.assertReady();
 results.push({mode:'diagnosis',elapsedMs:Date.now()-start,json:JSON.parse(raw),exact:parsed?.cause==='java-version',qaRunnerReturned:true,descriptorClosed:true,sourceUnchanged:true,fullAuthenticated:true,closeMs:diagReceipt.receipt.closeMs,volume:diagReceipt.receipt.volume});
 assert(parsed?.cause==='java-version');assert.equal(windows.size,0);
 mark('real fixed-marker diagnosis, no config writes, no fallback masquerading as model');
 // Abort only this fixture's window; no taskkill/firewall/elevation.
 checkpoint('start-cancel');
 const cancel=new qa.SandboxAssistantRunner(pinned),wrapped=drain.wrap(cancel),ctrl=new AbortController(),cancelBefore=stamp(modelPath);let cancelAt=0,stopAckMs=-1,observed=false,blockedSecond:Promise<boolean>|null=null;
 const cancelPrompt=compactRamPrompt('Установи ОЗУ до 4096 МБ',ctx)!.prompt;
 const onCancel=(_e:Electron.Event,w:BrowserWindow)=>{w.webContents.once('did-finish-load',()=>{observed=true;setTimeout(()=>{
  cancelAt=Date.now();ctrl.abort();wrapped.stop();stopAckMs=Date.now()-cancelAt;assert(w.isDestroyed()&&stopAckMs<2000,'STOP must promptly destroy its exact owned window');
  // Synchronously try the next actual runner during STOP, before previous
  // read-only descriptor close. The shared barrier must refuse without creating a stage.
  assert(drain.pending);const candidate=drain.wrap(new qa.SandboxAssistantRunner(pinned));
  blockedSecond=candidate.generate(cancelPrompt,new AbortController().signal).then(()=>false,e=>e instanceof Error&&/Предыдущая локальная модель/.test(e.message));
 },50);});};
 resetQaRunnerOutcome();app.on('browser-window-created',onCancel);try{
  await assert.rejects(wrapped.generate(cancelPrompt,ctrl.signal),e=>e instanceof Error&&!(e instanceof AssistantCleanupFailure)&&/ИИ остановлен/.test(e.message));
 }finally{app.off('browser-window-created',onCancel);wrapped.stop();}
 assert(blockedSecond&&await blockedSecond,'second real runner blocked before prior cleanup');
 const cancelReceipt=closedOutcome(modelPath,cancelBefore,true);assert(!drain.pending&&!drain.failed);drain.assertReady();
 assert(observed&&cancelAt>0);const cancelMs=Date.now()-cancelAt;assert(cancelMs<50000);assert.equal(windows.size,0);
 results.push({mode:'cancel',elapsedMs:cancelMs,stage:'sandbox loaded; interrupted near model fetch',stopAckMs,closeMs:cancelReceipt.receipt.closeMs,volume:cancelReceipt.receipt.volume,descriptorClosed:true,sourceUnchanged:true,boundaryClosed:true,drainReleased:true,blockedSecond:true});
 mark('cancelled real sandbox terminated and read-only descriptor closed before drain release; overlapping second inference refused');
 // A new real model inference may begin only AFTER the prior descriptor
 // is closed and the shared barrier has released. No fake recovery output.
 checkpoint('start-post-cancel');const afterBefore=stamp(modelPath),afterStarted=Date.now();resetQaRunnerOutcome();
 const afterRaw=await drain.wrap(new qa.SandboxAssistantRunner(pinned)).generate(cancelPrompt,new AbortController().signal);
 const afterReceipt=closedOutcome(modelPath,afterBefore,false,afterRaw);drain.assertReady();const afterParsed=parseRequestedRamProposal(afterRaw,ctx,4096);assert(afterParsed?.actions[0]?.kind==='ram'&&afterParsed.actions[0].mb===4096);assert.equal(windows.size,0);
 results.push({mode:'post-cancel',elapsedMs:Date.now()-afterStarted,exact:true,json:JSON.parse(afterRaw),descriptorClosed:true,sourceUnchanged:true,fullAuthenticated:true,closeMs:afterReceipt.receipt.closeMs,volume:afterReceipt.receipt.volume});
 mark('new real Qwen inference succeeds only after prior cancel and actual descriptor close');
 assert.equal(canaryHits,0);assert.equal(outgoing,0);assert.equal(await hashFile(modelPath),model.sha256);assert.deepEqual(fs.readFileSync(sentinel),small);assert.deepEqual(fs.readFileSync(hard),small);assert(!fs.existsSync(tempRoot));
 assert(!fs.existsSync(path.join(userData,'config.json'))&&!fs.existsSync(path.join(userData,'instances')));
 mark('all six real/invalid/cancel cases close owned read-only descriptor; no stage, unrelated source unchanged, no HTTP(S) sends/config/auth');
}
void run().then(()=>{server?.close();checkpoint('fixture-complete');write(true);app.exit(0);},err=>{server?.close();for(const w of windows)if(!w.isDestroyed())w.destroy();write(false,err);app.exit(1);});
