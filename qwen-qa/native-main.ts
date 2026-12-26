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
import {MODEL_CATALOG,LOCAL_MODEL_RUNTIME_RELEASE_READY,LOCAL_ASSISTANT_NATIVE_CLEANUP_READY,LOCAL_RAM_MUTATION_RELEASE_READY} from '../src/shared/assistantModelCatalog';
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
assert.equal(LOCAL_MODEL_RUNTIME_RELEASE_READY,false);assert.equal(LOCAL_ASSISTANT_NATIVE_CLEANUP_READY,false);assert.equal(LOCAL_RAM_MUTATION_RELEASE_READY,false);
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
const names=()=>fs.existsSync(tempRoot)?fs.readdirSync(tempRoot):[];
const addedFile=(before:string[])=>{const added=names().filter(x=>!before.includes(x));assert.equal(added.length,1);assert(/^inference-[a-f0-9-]{36}\.gguf$/.test(added[0]));const p=path.join(tempRoot,added[0]),st=fs.lstatSync(p);assert(st.isFile()&&!st.isSymbolicLink()&&st.nlink===1);return {p,st};};
const reject=async(p:Promise<unknown>)=>{let failed=false;try{await p;}catch{failed=true;}assert(failed);};
const rejectedCleanup=async(p:Promise<unknown>)=>{await assert.rejects(p,AssistantCleanupFailure);};
const observedRaw=()=>{const observed=takeQaRunnerOutcome();assert(observed&&!observed.failed&&!observed.disposed&&observed.boundaryClosed&&typeof observed.raw==='string','inert cleanup refused; only QA observer may read synthetic model output');return observed.raw;};
// Synchronously load bundled fixture modules after setting isolated paths,
// and register the custom scheme before any async I/O can let Electron become ready.
const untouched=require('../src/main/localAssistantRunner') as typeof import('../src/main/localAssistantRunner');
const qa=require('../src/main/localAssistantRunner-qa') as typeof import('../src/main/localAssistantRunner-qa');
const tempOps=require('../src/main/assistantTemp') as typeof import('../src/main/assistantTemp');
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
 // A junction is inside the disposable QA profile, points only at another disposable synthetic folder.
 const outside=path.join(privateRoot,'outside');fs.mkdirSync(outside);const sentinel=path.join(outside,'keep.txt');fs.writeFileSync(sentinel,'KEEP',{flag:'wx'});
 const junctionRoot=path.join(privateRoot,'junction-fixture');fs.mkdirSync(junctionRoot);
 const junction=path.join(junctionRoot,'assistant-temp');
 fs.symlinkSync(outside,junction,'junction');assert(fs.lstatSync(junction).isSymbolicLink());
 await reject(tempOps.createAssistantTemp(junctionRoot,model.size));
 assert.deepEqual(fs.readdirSync(outside),['keep.txt']);assert.equal(fs.readFileSync(sentinel,'utf8'),'KEEP');assert(fs.lstatSync(junction).isSymbolicLink());
 // No deletion of a junction, even our own; ephemeral hosted runner discards it.
 mark('actual Windows staging junction rejected, synthetic outside sentinel unchanged');
 // A wrong digest must fail before inference window. Cleanup adapter is intentionally inert.
 const badBefore=names();const bad=new qa.SandboxAssistantRunner({...pinned,digest:'0'.repeat(64)});resetQaRunnerOutcome();
 await rejectedCleanup(bad.generate('synthetic bad digest',new AbortController().signal));const badOutcome=takeQaRunnerOutcome();assert(badOutcome?.failed&&!badOutcome.disposed&&badOutcome.boundaryClosed&&badOutcome.raw===undefined);
 assert.equal(windows.size,0);const retainedBad=addedFile(badBefore);assert(retainedBad.st.size===model.size);
 mark('wrong digest refused before any window; captured bad temp retained, no unsafe deletion');
 const ctx:AssistantContext={build:{instanceId:'fixture',mcVersion:'1.20.1',loader:'vanilla',loaderVersion:null,ramMb:2048,nickname:'fixture',options:{},installedSha1:[],occupiedFiles:[],running:false},hardware:{totalRamMb:16384,freeRamMb:12288,cpuThreads:8,gpuTier:'integrated',freeDiskMb:50000},candidates:[]};
 for(const asked of [4096,3072]){
  checkpoint('start-ram-'+asked);
  const request=compactRamPrompt('Установи ОЗУ до '+asked+' МБ',ctx);assert(request);
  let observations:Promise<unknown>|null=null;
  const observe=(_e:Electron.Event,w:BrowserWindow)=>{
   const prefs=w.webContents.getLastWebPreferences();assert(prefs?.sandbox===true&&prefs.contextIsolation===true&&prefs.nodeIntegration===false&&!prefs.preload);
   w.webContents.once('did-finish-load',()=>{checkpoint('sandbox-loaded-'+asked);observations=w.webContents.executeJavaScript(`Promise.all([fetch(${JSON.stringify(canary)}).then(()=>false,()=>true),fetch('/package.json').then(r=>r.status===404,()=>false),Promise.resolve(typeof require==='undefined'&&typeof window.timor==='undefined'&&crossOriginIsolated)])`);});
  };
  app.on('browser-window-created',observe);const before=names(),runner=new qa.SandboxAssistantRunner(pinned),start=Date.now();
  resetQaRunnerOutcome();let raw:string;try{await rejectedCleanup(runner.generate(request.prompt,new AbortController().signal));raw=observedRaw();checkpoint('synthetic-model-observed-'+asked);}finally{app.off('browser-window-created',observe);}
  const parsed=parseRequestedRamProposal(raw,ctx,asked),json=JSON.parse(raw);
  assert(observations);assert.deepEqual(await observations,[true,true,true]);assert.equal(windows.size,0);
  const retained=addedFile(before);assert.equal(retained.st.size,model.size);assert.equal(await hashFile(retained.p),model.sha256);
  results.push({mode:'ram',asked,elapsedMs:Date.now()-start,json,exact:parsed!==null,productProposalReturned:false,cleanupRefused:true});
  assert(parsed?.actions[0]?.kind==='ram'&&parsed.actions[0].mb===asked,'real compact model output must match exact requested RAM');
  mark('real Windows packaged-like Electron compact Qwen '+asked+' MB, sandbox and forbidden fetches denied, owned temp explicitly retained/refused');
 }
 checkpoint('start-diagnosis');
 const failure:FailureContext={operation:'launch',exitCode:1,markers:['java-version']};
 const before=names(),diagnosis=new qa.SandboxAssistantRunner(pinned,'diagnosis'),start=Date.now();
 resetQaRunnerOutcome();await rejectedCleanup(diagnosis.generate(failurePrompt(failure),new AbortController().signal));const raw=observedRaw(),parsed=parseFailureModel(raw,failure);
 results.push({mode:'diagnosis',elapsedMs:Date.now()-start,json:JSON.parse(raw),exact:parsed?.cause==='java-version',productProposalReturned:false,cleanupRefused:true});
 assert(parsed?.cause==='java-version');assert.equal(windows.size,0);assert.equal(addedFile(before).st.size,model.size);
 mark('real fixed-marker diagnosis, no config writes, no fallback masquerading as model');
 // Abort only this fixture's window; no taskkill/firewall/elevation.
 checkpoint('start-cancel');
 const cancel=new qa.SandboxAssistantRunner(pinned),drain=new AssistantInferenceDrain(),wrapped=drain.wrap(cancel),ctrl=new AbortController(),cancelBefore=names();let cancelAt=0,observed=false;
 const onCancel=(_e:Electron.Event,w:BrowserWindow)=>{w.webContents.once('did-finish-load',()=>{observed=true;setTimeout(()=>{cancelAt=Date.now();ctrl.abort();cancel.stop();},50);});};
 resetQaRunnerOutcome();app.on('browser-window-created',onCancel);try{await rejectedCleanup(wrapped.generate(compactRamPrompt('Установи ОЗУ до 4096 МБ',ctx)!.prompt,ctrl.signal));}finally{app.off('browser-window-created',onCancel);cancel.stop();}
 const cancelOutcome=takeQaRunnerOutcome();assert(cancelOutcome?.failed&&!cancelOutcome.disposed&&cancelOutcome.boundaryClosed&&cancelOutcome.raw===undefined,'actual cancellation settled; only inert disposal refused');
 assert(!drain.pending&&drain.failed);assert.throws(()=>drain.assertReady(),AssistantCleanupFailure);
 assert(observed&&cancelAt>0);const cancelMs=Date.now()-cancelAt;assert(cancelMs<5000);assert.equal(windows.size,0);assert(addedFile(cancelBefore).st.size===model.size);
 results.push({mode:'cancel',elapsedMs:cancelMs,stage:'sandbox loaded; interrupted near model fetch',ownedTempRetained:true,cleanupRefused:true,boundaryClosed:true,drainLatched:true});
 assert.equal(canaryHits,0);assert.equal(outgoing,0);assert.equal(await hashFile(modelPath),model.sha256);assert.equal(fs.readFileSync(sentinel,'utf8'),'KEEP');
 assert(!fs.existsSync(path.join(userData,'config.json'))&&!fs.existsSync(path.join(userData,'instances')));
 mark('cancelled real sandbox terminated; all owned copies retained fail-closed; no HTTP(S) sends, no real config/auth');
}
void run().then(()=>{server?.close();checkpoint('fixture-complete');write(true);app.exit(0);},err=>{server?.close();for(const w of windows)if(!w.isDestroyed())w.destroy();write(false,err);app.exit(1);});
