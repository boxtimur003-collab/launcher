/** QA-ONLY packaged Electron entry. Not referenced by the production build. */
import { app, BrowserWindow, dialog, session } from 'electron';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { createHash } from 'node:crypto';
import { MODEL_REPO, MODEL_REVISION, MODEL_LICENSE, findCuratedModel, modelUrl } from '../../src/shared/assistantModelCatalog';
import { basicAssistantReply } from '../../src/shared/assistantBasic';
import type { ProgressEvent } from '../../src/shared/types';
import type { LocalAssistantApi, LocalAssistantFacts, LocalAssistantOffer, LocalAssistantState } from '../../src/shared/assistantApi';
import type { FailureReport } from '../../src/shared/assistantCrash';

// Refuse use outside the deliberately packaged, opt-in Windows fixture.
const SHA = '270cba1bd5109f42d03350f60406024560464db173c0e387d91f0426d3bd256d';
const SIZE = 1_185_376;
const report = process.env.TIMOR_ASSISTANT_QA_REPORT;
const fixture = process.env.TIMOR_ASSISTANT_QA_MODEL;
const curated=process.env.TIMOR_ASSISTANT_QA_CURATED==='1';
if (process.platform !== 'win32' || process.arch !== 'x64' || !app.isPackaged || process.env.TIMOR_ASSISTANT_QA !== '1' || (!fixture&&!curated) || !report) {
  console.error('This entry is only for the isolated opt-in packaged Windows fixture.'); app.exit(2); throw new Error('Unsupported QA invocation');
}
const canonical=(p:string)=>fs.realpathSync(p).toLowerCase();
assert.equal(path.basename(report),'result.json');
assert.equal(canonical(path.dirname(report)),canonical(path.dirname(path.dirname(process.execPath))), 'report must be inside QA staging');
const fixturePath = fixture??'';
for(const sw of ['disable-background-networking','disable-component-update','no-first-run','disable-sync']) app.commandLine.appendSwitch(sw);
if(!curated){const fixtureStat=fs.lstatSync(fixturePath);assert.ok(fixtureStat.isFile()&&!fixtureStat.isSymbolicLink()&&fixtureStat.size===SIZE);assert.equal(createHash('sha256').update(fs.readFileSync(fixturePath)).digest('hex'),SHA,'pinned public test model');}
// Production paths.ts derives its folder from appData. Redirect *before* importing ANY
// production module so even store/logger initialization cannot touch an existing profile.
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'timor-assistant-qa-'));
const appData = path.join(profile, 'appData');
const userData = path.join(appData, 'TimorLauncher');
fs.mkdirSync(userData, { recursive: true });
app.setPath('appData', appData);
app.setPath('userData', userData);
const sessionData=path.join(profile,'session');fs.mkdirSync(sessionData);app.setPath('sessionData',sessionData);
const checks: string[] = [];
// QA-only elapsed diagnostics. No paths, model text, hardware fingerprint or network data.
const qaStarted=Date.now();
let stageName='bootstrap',stageStarted=qaStarted;
const completedStages:Array<{stage:string;ms:number}>=[];
const enterStage=(name:string)=>{const now=Date.now();const previous={stage:stageName,ms:now-stageStarted};completedStages.push(previous);console.log('QA_STAGE',previous.stage,'elapsedMs',previous.ms,'next',name,'totalMs',now-qaStarted);stageName=name;stageStarted=now;};
// Two unchanged native cleanup calls can each consume their existing 30s limit.
// The extra five seconds is solely time for fixture observation of worker/file cleanup.
const QA_INTERRUPT_CLEANUP_MS=65_000;
const QA_TINY_TIMEOUT_MS=480_000;
const tempRoot = path.join(userData, 'assistant-temp');
const mark = (s: string) => { checks.push(s); console.log('PASS', s); };
const wait = (ms: number) => new Promise<void>(r => setTimeout(r, ms));
async function until(predicate: () => boolean, label: string, ms = 10000): Promise<void> {
  const end = Date.now() + ms; while (!predicate()) { if (Date.now() > end) throw new Error('Timeout: ' + label); await wait(25); }
}
async function rejected<T>(p: Promise<T>, label: string): Promise<void> {
  let failed = false; try { await p; } catch { failed = true; }
  assert.ok(failed, label); mark(label);
}
let main: BrowserWindow | null = null;
let canary: http.Server | null = null;
let canaryHits = 0;
const inference = new Set<BrowserWindow>();
const outgoing: string[] = [];
let reportWritten = false;
const writeReport = (ok: boolean, error?: unknown) => {
  if (reportWritten) return; reportWritten = true;
  fs.writeFileSync(report, JSON.stringify({ ok, checks, ...(ok ? {} : { error: error instanceof Error ? error.message : String(error) }), runtime: process.versions.electron, completedStages, currentStage:{stage:stageName,ms:Date.now()-stageStarted}, totalMs:Date.now()-qaStarted }, null, 2));
};
// Only the explicitly created QA profile is deleted, after the child exits. No real account data.
process.once('exit', () => { try { fs.rmSync(profile, { recursive: true, force: true }); } catch { /* parent test staging is also cleaned */ } });

async function run(): Promise<void> {
  enterStage('startup-and-native-guard');
  const [runner, host, paths, instances, settings, journal, planner, tray] = await Promise.all([
    import('../../src/main/localAssistantRunner'), import('../../src/main/localAssistant'), import('../../src/main/paths'),
    import('../../src/main/instances'), import('../../src/main/store'), import('../../src/main/assistantRamJournal'),
    import('../../src/shared/buildAssistant'), import('../../src/main/tray'),
  ]);
  assert.equal(canonical(paths.dataDir),canonical(userData), 'synthetic appData path');
  assert.ok(!app.isReady(),'register the real scheme before app.ready');
  runner.registerLocalAiScheme(); // real production scheme, before app.ready
  await app.whenReady();
  assert.ok(app.isPackaged && process.platform === 'win32'); mark('packaged Windows guard and isolated data root');
  // Main test page has no external content or network. Inference uses its own real
  // isolated session and the runner's unmodified onBeforeRequest rule.
  session.defaultSession.webRequest.onBeforeRequest({ urls: ['http://*/*','https://*/*'] }, (_details,cb)=>cb({cancel:true}));
  canary = http.createServer((_req,res)=>{ canaryHits++; res.writeHead(204); res.end(); });
  await new Promise<void>((res,rej)=>{canary!.once('error',rej);canary!.listen(0,'127.0.0.1',res);});
  const address = canary.address(); assert.ok(address && typeof address !== 'string');
  const canaryUrl = `http://127.0.0.1:${address.port}/forbidden`;
  assert.ok(os.freemem() >= 3 * 1024**3, 'Windows QA needs >=3 GiB free RAM (same real model gate)');
  settings.setSettings({ ramMb: 1024, closeToTray: true, instancesDir: path.join(userData,'instances') });
  const recovery = instances.createInstanceRecord({ name:'QA recovery', mcVersion:'1.21.11', loader:'vanilla',loaderVersion:null });
  instances.updateInstance(recovery.id,{ramMb:2048});
  const store = new journal.RamJournalStore(path.join(userData,'assistant-ram-journal.json'));
  store.put({version:1,status:'prepared',target:{id:recovery.id,createdAt:recovery.createdAt,mcVersion:recovery.mcVersion,loader:recovery.loader,loaderVersion:recovery.loaderVersion},before:null,after:2048});
  const instance = instances.createInstanceRecord({ name:'QA memory',mcVersion:'1.21.11',loader:'vanilla',loaderVersion:null });
  // Actual Windows junction attack against disabled startup: outside matching names must survive.
  const outside=path.join(profile,'qa-unrelated');fs.mkdirSync(path.join(outside,'inference-123456'),{recursive:true});const outsideSentinel=path.join(outside,'inference-123456','keep.txt');fs.writeFileSync(outsideSentinel,'untouched');fs.symlinkSync(outside,tempRoot,'junction');
  host.registerLocalAssistant(()=>main);
  assert.equal(fs.readFileSync(outsideSentinel,'utf8'),'untouched');assert.ok(fs.lstatSync(tempRoot).isSymbolicLink());
  const confined=await import('../../src/main/assistantTemp');await rejected(confined.createAssistantTemp(userData,8),'native parent junction refused; disabled startup leaves unrelated files intact');assert.equal(fs.readFileSync(outsideSentinel,'utf8'),'untouched');fs.unlinkSync(tempRoot);
  assert.equal(instances.getInstance(recovery.id).ramMb,null);assert.equal(store.get(),null);mark('prepared journal startup recovery restores inherited value');
  // Actual production preload and host IPC; no social/Firebase renderer is opened.
  main = new BrowserWindow({ show:false, width:640,height:480, webPreferences:{preload:path.join(__dirname,'../preload/index.js'),contextIsolation:true,nodeIntegration:false,sandbox:true,webSecurity:true,devTools:false} });
  const win = main;
  host.bindLocalAssistantWindow(win);
  tray.initTray(()=>main,path.join(__dirname,'../../build/icon.png'));
  assert.ok(tray.trayAvailable(),'Windows fixture must support the production tray path');
  fs.writeFileSync(path.join(userData,'tray-hint-shown'),'qa'); // no test toast to desktop
  win.on('close',e=>tray.hideInsteadOfClose(e));
  win.on('closed',()=>{main=null;});
  const observe = (_e: Electron.Event,w: BrowserWindow) => {
    if(w===win) return;
    inference.add(w); w.once('closed',()=>inference.delete(w));
    // Observe real network send boundary; do not replace runner's blocking handler.
    w.webContents.session.webRequest.onBeforeSendHeaders({urls:['http://*/*','https://*/*']},(d,cb)=>{
      outgoing.push(new URL(d.url).origin);cb({requestHeaders:d.requestHeaders});
    });
  };
  app.on('browser-window-created',observe);
  await win.loadFile(path.join(__dirname,'../renderer/qa-index.html'));
  win.show(); await until(()=>win.isVisible()&&!win.isMinimized(),'main visible');
  const call = <T>(name:keyof LocalAssistantApi,args:unknown[]=[]):Promise<T> => win.webContents.executeJavaScript(`window.timor.assistant[${JSON.stringify(name)}](...${JSON.stringify(args)})`) as Promise<T>;
  const state = ()=>call<LocalAssistantState>('state');
  const facts = ()=>call<LocalAssistantFacts>('facts',[instance.id]);
  const suggest = ()=>call<LocalAssistantOffer|null>('propose',[instance.id,'QA deterministic RAM plan',false]);
  const modelRun = ()=>call<LocalAssistantOffer|null>('propose',[instance.id,'QA: only safe RAM plan, JSON',true]);
  const cleaned=()=>inference.size===0&&(!fs.existsSync(tempRoot)||fs.readdirSync(tempRoot).length===0);
  enterStage('assistant-opt-in-calibration-and-catalog');
  let s=await state();assert.ok(s.available&&!s.enabled&&!s.busy&&!s.model);assert.equal(host.rememberAssistantFailure('launch',instance.id,['NullPointerException: QA_ONLY_SECRET'],1),undefined);mark('assistant defaults off, no model, no failure recording');
  await rejected(suggest(),'disabled proposal refused');
  await call('enable',[true]);assert.ok((await state()).enabled);mark('explicit opt-in');
  await rejected(call('downloadModel',['https://example.test/anything.gguf']),'unlisted model URL rejected before network');
  await rejected(call('downloadModel',['qwen-q4']),'disabled Q4 is not downloadable');await rejected(call('downloadModel',['qwen-q6']),'disabled Q6 is not downloadable');
  await call('calibrate');const setup=(await state()).calibration;assert.ok(setup&&Array.isArray(setup.eligible));assert.deepEqual(Object.keys(setup).sort(),['eligible','reason','recommended','tier']);assert.equal((await state()).model,null);assert.deepEqual(outgoing,[]);assert.equal(canaryHits,0);mark('native bounded calibration selects only catalog IDs without downloading or hardware fingerprint');
  await call('resetSetup');assert.equal((await state()).calibration,null);

  if(curated){
    enterStage('managed-catalog-and-consent');
    // Only public official Qwen Q3 bytes; no fixture weight or user data. Native production
    // IPC/consent/abort/progress/downloader and inference are used, not replaced by a mock.
    const model=findCuratedModel('qwen-q3');assert.ok(model);assert.equal(model.size,432041824);assert.equal(model.sha256,'590d2479d401db206fe12a4562294d2de6211e06338a6e34fbad64b32f1469d0');assert.equal(MODEL_REPO,'Qwen/Qwen2.5-0.5B-Instruct-GGUF');assert.equal(MODEL_REVISION,'9217f5db79a29953eb74d5343926648285ec7e67');assert.equal(MODEL_LICENSE,'Apache-2.0');
    const budget=(await state()).calibration;assert.equal(budget,null);await call('calibrate');assert.ok((await state()).calibration?.eligible.includes(model.id),'Windows QA machine must actually qualify for Q3');
    assert.match(basicAssistantReply('Привет!'),/без модели/);mark('Russian greeting is the built-in rules helper, not model inference');
    const dir=path.join(userData,'assistant-models'),partial=path.join(dir,model.file+'.part'),complete=path.join(dir,model.file);
    const disabled=[findCuratedModel('qwen-q4')!,findCuratedModel('qwen-q6')!].map(x=>x.file);fs.mkdirSync(dir,{recursive:true});for(const name of disabled)fs.writeFileSync(path.join(dir,name),'QA user-managed sentinel');
    const length=()=>{try{return fs.statSync(partial).size;}catch{return 0;}};
    await win.webContents.executeJavaScript('globalThis.__qaProgress=[];window.timor.on.progress(e=>{if(e.scope==="assistant")globalThis.__qaProgress.push(e);});true;');
    const getProgress=()=>win.webContents.executeJavaScript('globalThis.__qaProgress') as Promise<ProgressEvent[]>;
    const oldBox=dialog.showMessageBox,originalFetch=globalThis.fetch;let consent=0;let closedNetwork=false;const requests:Array<{range:string|null;initial:boolean;status?:number}>=[];
    // Test-only consent click, not production automatic approval. All real fetch calls are
    // additionally restricted to this exact public model's pinned initial URL and approved CDN hosts.
    dialog.showMessageBox=(async(_window:BrowserWindow,options:Electron.MessageBoxOptions)=>{assert.match(options.detail??'',/Qwen\/Qwen2.5-0.5B-Instruct-GGUF/);assert.match(options.detail??'',/Apache-2.0/);assert.ok(options.buttons?.[0]==='Отмена'&&options.defaultId===0);return {response:++consent===1?0:1,checkboxChecked:false};}) as typeof dialog.showMessageBox;
    globalThis.fetch=(async(input:Parameters<typeof fetch>[0],init?:RequestInit)=>{assert.ok(!closedNetwork,'no main fetch after model verified');const url=new URL(String(input)),initial=url.href===modelUrl(model);assert.ok(initial||(['us.aws.cdn.hf.co','eu.aws.cdn.hf.co','cas-bridge.xethub.hf.co','cdn-lfs.huggingface.co','cdn-lfs-us-1.hf.co'].includes(url.hostname)&&url.protocol==='https:'));assert.equal(init?.credentials,'omit');assert.equal(init?.redirect,'manual');const request={range:new Headers(init?.headers).get('range'),initial,status:0};requests.push(request);const result=await originalFetch(input,init);request.status=result.status;return result;}) as typeof fetch;
    try{
      await call('downloadModel',[model.id]);assert.equal(consent,1);assert.equal(requests.length,0);assert.equal((await state()).model,null);mark('native default cancel causes no download or model');
      enterStage('managed-transfer-background');
      const first=call<LocalAssistantState>('downloadModel',[model.id]).then(s=>({ok:true,s}),()=>({ok:false,s:null}));
      await until(()=>length()>512*1024,'actual Qwen partial begins',120000);assert.ok(requests.some(r=>r.initial&&r.range===null));mark('managed explicit consent; live pinned Qwen transfer started');
      const before=length();win.minimize();await until(()=>win.isMinimized(),'native window minimized');await until(()=>length()>before||fs.existsSync(complete),'background transfer progressed',30000);assert.ok(length()>before||fs.existsSync(complete));mark('managed download continues while native window minimized');
      win.restore();win.show();await until(()=>win.isVisible()&&!win.isMinimized(),'native window restored');
      // On the unlikely very fast provider, fully complete before pause is not a failure of the
      // app, but it does not count as resume proof: the dedicated test intentionally requires it.
      assert.ok(!fs.existsSync(complete),'provider finished before interruption; resume not demonstrated');await call('stop');assert.equal((await first).ok,false);const offset=length();assert.ok(offset>0&&offset<model.size&&offset<=64*1024*1024,'resume bandwidth budget; stop rather than redownload a large partial');
      enterStage('managed-resume-and-integrity');
      await call('downloadModel',[model.id]);assert.ok(requests.some(r=>r.initial&&r.range===`bytes=${offset}-`));assert.ok(requests.some(r=>r.range===`bytes=${offset}-`&&[206,200].includes(r.status??0)));mark('managed partial persisted; actual resume requested exact byte offset');
      const selected=await state();assert.equal(selected.model?.size,model.size);assert.equal(selected.cachedModelId,model.id);const hash=createHash('sha256');for await(const chunk of fs.createReadStream(complete))hash.update(chunk);assert.equal(hash.digest('hex'),model.sha256);assert.equal(fs.statSync(complete).size,model.size);assert.equal(fs.existsSync(partial),false);assert.deepEqual(fs.readdirSync(dir).sort(),[model.file,'selection.json',...disabled].sort());for(const name of disabled)assert.equal(fs.readFileSync(path.join(dir,name),'utf8'),'QA user-managed sentinel');mark('managed Qwen size and independent SHA256 verified; disabled user files retained');
      const progress=await getProgress();assert.ok(progress.some(e=>e.status==='running')&&progress.some(e=>e.status==='done'&&e.percent===100));mark('native Downloads progress emitted start and verified completion');
      enterStage('managed-offline-inference-and-cleanup');
      closedNetwork=true;const archived=host.rememberAssistantFailure('import',null,['ZipException: synthetic test archive QA_ONLY_SECRET'],null);assert.ok(archived);const result=await call<FailureReport>('diagnose',[archived,true]);assert.ok(['model','baseline'].includes(result.source));assert.equal(result.cause,'archive');assert.equal(result.repairAvailable,false);assert.doesNotMatch(JSON.stringify(result),/QA_ONLY_SECRET/);assert.equal(await call('repairFailure',[archived]),null);await until(cleaned,'real Qwen temporary inference cleanup',15000);assert.deepEqual(outgoing,[]);assert.equal(canaryHits,0);mark('real Qwen local GGUF diagnostic inference; no HTTP(S), no repair');
      enterStage('managed-cache-reopen-and-account-boundary');
      await call('clearModel');await call('downloadModel',[model.id]);assert.equal((await state()).model?.size,model.size);assert.equal((await state()).cachedModelId,model.id);mark('managed selection reopens verified cache without network');
      await call('enable',[false]);assert.ok(!(await state()).model);assert.ok(!(await state()).calibration);assert.equal(instances.getInstance(instance.id).ramMb,null);mark('account disable clears selected model and no build mutation');
    }finally{dialog.showMessageBox=oldBox;globalThis.fetch=originalFetch;}
    app.off('browser-window-created',observe);assert.deepEqual(outgoing,[]);assert.equal(canaryHits,0);mark('all tool activity stayed in isolated fixture');return;
  }

  enterStage('tiny-failure-journal-and-ram-approval');
  const f=await facts(); const limit=planner.assistantRamLimit(f.hardware);assert.ok(limit>=1280, 'enough RAM for distinct safe plan');
  const unknown=host.rememberAssistantFailure('launch',instance.id,['Unknown QA failure C:/QA_Secret/path?token=QA_ONLY_SECRET'],1);assert.ok(unknown);
  const archive=host.rememberAssistantFailure('import',null,['ZipException: C:/QA_Secret/archive.zip token=QA_ONLY_SECRET'],null,{fromMb:1024,toMb:1536});assert.ok(archive);
  await rejected(call('repairFailure',[unknown]),'repair requires prior explicit failure review');
  const unknownReport=await call<FailureReport>('diagnose',[unknown,false]);assert.equal(unknownReport.cause,'failure');assert.equal(unknownReport.repairAvailable,false);assert.equal(await call('repairFailure',[unknown]),null);
  const importReport=await call<FailureReport>('diagnose',[archive,false]);assert.deepEqual(importReport.markers,['archive']);assert.equal(importReport.repairAvailable,false);assert.equal(await call('repairFailure',[archive]),null);assert.doesNotMatch(JSON.stringify(importReport),/QA_Secret|QA_ONLY_SECRET|token=/);assert.equal(instances.getInstance(instance.id).ramMb,null);mark('synthetic unknown crash and archive import are read-only and sanitized');
  await rejected(call('diagnose',['forged-failure-id',false]),'forged failure id refused');
  const heap=host.rememberAssistantFailure('launch',instance.id,['OutOfMemoryError: Java heap space QA_ONLY_SECRET'],1,{fromMb:1024,toMb:1536});assert.ok(heap);
  const heapReport=await call<FailureReport>('diagnose',[heap,false]);assert.equal(heapReport.cause,'heap-memory');
  const heapOffer=await call<LocalAssistantOffer|null>('repairFailure',[heap]);if(heapReport.repairAvailable){assert.ok(heapOffer);assert.equal(heapOffer.newMb,1536);assert.equal(instances.getInstance(instance.id).ramMb,null);await call('apply',[instance.id,heapOffer.token]);assert.equal(instances.getInstance(instance.id).ramMb,1536);assert.equal(store.get()?.status,'committed');await call('undo');assert.equal(instances.getInstance(instance.id).ramMb,null);}else assert.equal(heapOffer,null);
  mark('known heap repair is preview-only, capped, journal-confirmed and reversible when eligible');

  let plan=await suggest();assert.ok(plan&&plan.newMb>=1024&&plan.newMb<=limit&&plan.newMb%256===0&&plan.usesDefault&&plan.oldMb===1024);
  assert.equal(instances.getInstance(instance.id).ramMb,null);mark('explicit preview only, real hardware cap, inherited current value untouched');
  await rejected(call('apply',[instance.id,'forged-token']),'forged approval rejected');
  await call('apply',[instance.id,plan.token]);assert.equal(instances.getInstance(instance.id).ramMb,plan.newMb);
  assert.equal(store.get()?.status,'committed');mark('valid approved RAM mutation journal committed');
  await rejected(call('apply',[instance.id,plan.token]),'one-time approval replay refused');
  await call('undo');assert.equal(instances.getInstance(instance.id).ramMb,null);assert.equal(store.get(),null);mark('undo restores raw inherited value');
  plan=await suggest();assert.ok(plan);instances.updateInstance(instance.id,{ramMb:1280});
  await rejected(call('apply',[instance.id,plan.token]),'stale approval after manual change refused');assert.equal(instances.getInstance(instance.id).ramMb,1280);
  instances.updateInstance(instance.id,{ramMb:null});plan=await suggest();assert.ok(plan);await call('apply',[instance.id,plan.token]);
  const changed=plan.newMb===1280?1536:1280;instances.updateInstance(instance.id,{ramMb:changed});
  await rejected(call('undo'),'undo conflict refuses to overwrite later edit');assert.equal(instances.getInstance(instance.id).ramMb,changed);
  instances.updateInstance(instance.id,{ramMb:plan.newMb});await call('undo');assert.equal(instances.getInstance(instance.id).ramMb,null);
  // QA-only replacement for the native open-file dialog; only the pinned fixture is returned.
  const oldDialog=dialog.showOpenDialog;const pick=async (hash:string)=>{
    dialog.showOpenDialog=(async()=>({canceled:false,filePaths:[fixturePath]})) as typeof dialog.showOpenDialog;
    try{await call('pickModel',[hash]);}finally{dialog.showOpenDialog=oldDialog;}
  };
  enterStage('tiny-wrong-digest-and-native-cleanup');
  await pick('0'.repeat(64));await rejected(modelRun(),'wrong pinned digest refused before inference');await until(cleaned,'wrong digest temporary copy cleaned');
  await pick(SHA);assert.equal((await state()).model?.size,SIZE);mark('fixed local GGUF selected via production verification path');
  // Exercise the real packaged custom protocol directly for an observable JSON result.
  enterStage('tiny-direct-inference-and-native-cleanup');
  let isolationCheck:Promise<boolean>|null=null;
  const onDirect = (_e: Electron.Event,w: BrowserWindow)=>{
    if(w===win)return;
    w.webContents.once('did-finish-load',()=>{isolationCheck=w.webContents.executeJavaScript(`Promise.all([fetch(${JSON.stringify(canaryUrl)}).then(()=>false,()=>true),fetch('/package.json').then(r=>r.status===404,()=>false)])`).then((out:unknown)=>Array.isArray(out)&&out.every(x=>x===true),()=>false);});
  };
  app.on('browser-window-created',onDirect);
  const direct=new runner.SandboxAssistantRunner({path:fixturePath,name:'stories260K.gguf',size:SIZE,digest:SHA});
  const raw=await direct.generate('QA tiny model, return JSON only.',new AbortController().signal);
  app.off('browser-window-created',onDirect);
  const parsed=JSON.parse(raw);assert.equal(parsed.version,1);assert.ok(Array.isArray(parsed.actions)&&parsed.actions.length<=1);
  assert.ok(isolationCheck && await isolationCheck,'real custom protocol denied forbidden path and loopback canary');assert.equal(canaryHits,0);assert.deepEqual(outgoing,[]);
  await until(cleaned,'direct inference worker/temp cleanup');mark('packaged local custom scheme and actual WASM inference, no HTTP(S) send, forbidden path and loopback fetch denied');
  enterStage('tiny-model-plan-and-native-cleanup');
  const modelPlan=await modelRun();if(modelPlan){assert.equal(modelPlan.source,'model');assert.ok(modelPlan.newMb<=planner.assistantRamLimit((await facts()).hardware));await call('stop');}
  assert.equal(instances.getInstance(instance.id).ramMb,null);await until(cleaned,'approved model run cleanup');mark('model output cannot apply automatically');
  enterStage('tiny-diagnosis-inference-and-native-cleanup');
  let diagnosisWorker=false;const sawDiagnosis=(_e:Electron.Event,w:BrowserWindow)=>{if(w!==win)diagnosisWorker=true;};app.on('browser-window-created',sawDiagnosis);
  const modelReport=await call<FailureReport>('diagnose',[archive,true]);app.off('browser-window-created',sawDiagnosis);
  enterStage('tiny-diagnosis-assertions');
  assert.ok(diagnosisWorker,'explicit local failure analysis starts the actual inference sandbox');assert.ok(['model','baseline'].includes(modelReport.source));assert.deepEqual(modelReport.markers,['archive']);assert.equal(modelReport.cause,'archive');assert.equal(modelReport.repairAvailable,false);assert.doesNotMatch(JSON.stringify(modelReport),/QA_Secret|QA_ONLY_SECRET|token=/);assert.equal(await call('repairFailure',[archive]),null);assert.equal(instances.getInstance(instance.id).ramMb,null);await until(cleaned,'failure inference worker/temp cleanup');assert.deepEqual(outgoing,[]);assert.equal(canaryHits,0);mark('actual local model failure analysis is sanitized read-only with safe fallback');
  enterStage('tiny-account-boundary');
  await call('enable',[false]);assert.ok(!(await state()).enabled&&!(await state()).model);await call('enable',[true]);await rejected(call('diagnose',[archive,false]),'disable/account boundary clears prior failure IDs and model');
  await pick(SHA);assert.equal((await state()).model?.size,SIZE);

  async function interrupt(kind:'minimize'|'tray'|'close'){
    enterStage('tiny-interrupt-'+kind+'-worker-start');
    const created=new Promise<BrowserWindow>(resolve=>{const listener=(_e:Electron.Event,w:BrowserWindow)=>{if(w!==win){app.off('browser-window-created',listener);resolve(w)}};app.on('browser-window-created',listener);});
    const done=modelRun().then(()=>({rejected:false}),()=>({rejected:true}));
    const worker=await Promise.race([created,wait(10000).then(()=>{throw Error('Inference window not created: '+kind)})]);assert.ok(!worker.isDestroyed());
    // Return to event loop so runner has stored its window before interrupting.
    await new Promise<void>(resolve=>setImmediate(resolve));
    enterStage('tiny-interrupt-'+kind+'-native-window');
    if(kind==='minimize')win.minimize();else win.close();
    if(kind==='close') {
      // Electron can leave executeJavaScript's response pending when the sending renderer
      // is destroyed. Observe the actual native lifetime/cleanup instead of awaiting it.
      await until(()=>win.isDestroyed(),'main window destroyed on full close');
    } else {
      const result=await done;assert.ok(result.rejected,'inference must be interrupted on '+kind);
    }
    enterStage('tiny-interrupt-'+kind+'-native-cleanup');
    await until(cleaned,'worker and temp cleanup after '+kind,QA_INTERRUPT_CLEANUP_MS);assert.equal(canaryHits,0);assert.deepEqual(outgoing,[]);mark('in-flight inference stopped and cleaned on '+kind);
  }
  await interrupt('minimize');assert.ok(win.isMinimized());win.restore();win.show();await until(()=>win.isVisible()&&!win.isMinimized(),'restored main');
  await interrupt('tray');assert.ok(!win.isDestroyed()&&!win.isVisible());tray.showMainWindow();await until(()=>win.isVisible()&&!win.isMinimized(),'tray restored');
  settings.setSettings({closeToTray:false});await interrupt('close');assert.ok(win.isDestroyed());
  app.off('browser-window-created',observe);assert.equal(canaryHits,0);assert.deepEqual(outgoing,[]);mark('all tool activity stayed in isolated fixture');
}
app.on('window-all-closed',()=>{/* allow QA to finish checking worker cleanup */});
const timeout=setTimeout(()=>{writeReport(false,new Error('QA timeout'));app.exit(1);},curated?660_000:QA_TINY_TIMEOUT_MS);
run().then(()=>{clearTimeout(timeout);writeReport(true);canary?.close();app.exit(0);},err=>{clearTimeout(timeout);writeReport(false,err);console.error(err);canary?.close();app.exit(1);});
