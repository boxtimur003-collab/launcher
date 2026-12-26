/** Packaged synthetic host + exact stock preload + actual React Dock.
 * No production app entry, live Firebase, real account, updater, game or network. */
import {app,BrowserWindow,session} from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {assertQaInvocation,resetQaRunnerOutcome,takeQaRunnerOutcome} from '../src/main/qaGuard';
import {armQaModelPicker,pickerCalls} from '../src/main/qaHostGuard';
import {MODEL_CATALOG,LOCAL_MODEL_RUNTIME_RELEASE_READY,LOCAL_ASSISTANT_MANUAL_READONLY_READY,LOCAL_ASSISTANT_NATIVE_CLEANUP_READY,LOCAL_RAM_MUTATION_RELEASE_READY,LOCAL_ASSISTANT_MANAGED_DOWNLOAD_READY} from '../src/shared/assistantModelCatalog';
import {assistantRamLimit} from '../src/shared/buildAssistant';
import type {LocalAssistantState,LocalAssistantOffer,LocalAssistantFacts} from '../src/shared/assistantApi';
const stage=process.env.QWEN_NATIVE_QA_STAGE,modelPath=process.env.QWEN_NATIVE_QA_MODEL,reportPath=process.env.QWEN_NATIVE_QA_REPORT,mode=process.env.QWEN_HOST_QA_MODE;
assert(stage&&modelPath&&reportPath&&(mode==='default'||mode==='active')&&process.platform==='win32'&&process.arch==='x64'&&app.isPackaged&&process.env.QWEN_NATIVE_QA==='1');
assert(path.resolve(reportPath)===path.join(stage,'result-'+mode+'.json'));
const privateRoot=path.join(stage,'private',mode),appData=path.join(privateRoot,'home','AppData','Roaming'),sessionData=path.join(privateRoot,'session');
assert(fs.lstatSync(privateRoot).isDirectory()&&!fs.lstatSync(privateRoot).isSymbolicLink());
fs.mkdirSync(sessionData);app.setPath('appData',appData);app.setPath('sessionData',sessionData);
for(const sw of ['disable-background-networking','disable-component-update','no-first-run','disable-sync'])app.commandLine.appendSwitch(sw);
app.enableSandbox();
for(const gate of [LOCAL_MODEL_RUNTIME_RELEASE_READY,LOCAL_ASSISTANT_MANUAL_READONLY_READY,LOCAL_ASSISTANT_NATIVE_CLEANUP_READY,LOCAL_RAM_MUTATION_RELEASE_READY,LOCAL_ASSISTANT_MANAGED_DOWNLOAD_READY])assert.equal(gate,false);
let mainFetchAttempts=0,outgoing=0,blockedHttp=0,reportWritten=false;
globalThis.fetch=async()=>{mainFetchAttempts++;throw Error('Synthetic host network disabled');};
// Configure synthetic paths before loading real app paths/store or host.
const paths=require('../src/main/paths') as typeof import('../src/main/paths');
assertQaInvocation();assert.equal(paths.dataDir,path.join(appData,'TimorLauncher'));
const stock=require('../src/main/localAssistant') as typeof import('../src/main/localAssistant');
const gated=require('../src/main/localAssistant-qa') as typeof import('../src/main/localAssistant-qa');
const runner=require('../src/main/localAssistantRunner') as typeof import('../src/main/localAssistantRunner');
const {assistantFailures}=require('../src/main/assistantFailures') as typeof import('../src/main/assistantFailures');
assert(!app.isReady());runner.registerLocalAiScheme();
const model=MODEL_CATALOG[0],instance='fixture-instance',metadata=path.join(paths.defaultInstancesDir,instance,'timor-instance.json');
fs.mkdirSync(path.dirname(metadata),{recursive:true});const originalMeta=JSON.stringify({id:instance,name:'Synthetic Minecraft',createdAt:1700000000000,mcVersion:'1.20.1',loader:'vanilla',loaderVersion:null,ramMb:2048});fs.writeFileSync(metadata,originalMeta,{flag:'wx'});
const shaFile=async(p:string)=>{const h=createHash('sha256');for await(const chunk of fs.createReadStream(p))h.update(chunk);return h.digest('hex');};
const stamp=(file:string)=>{const st=fs.lstatSync(file,{bigint:true});assert(st.isFile()&&!st.isSymbolicLink()&&st.nlink===1n);return [st.dev,st.ino,st.size,st.birthtimeNs,st.mtimeNs,st.ctimeNs,st.nlink].map(String);};
const modelBefore=stamp(modelPath),metaBefore=stamp(metadata),checks:string[]=[],results:Record<string,unknown>[]=[];
let mainWindow:BrowserWindow|null=null;const inferenceWindows=new Set<BrowserWindow>();let inferenceCreated=0;
const safe=(e:unknown)=>String(e instanceof Error?e.message:e).replaceAll(stage,'[synthetic-stage]').replaceAll(modelPath,'[pinned-model]').slice(0,200);
const progress=(phase:string)=>{fs.writeFileSync(path.join(stage,'progress.json'),JSON.stringify({phase:mode+'-'+phase,checks,results,canaryHits:0,outgoing}));console.log('HOST_QA_STAGE',mode,phase);};
const mark=(s:string)=>{checks.push(s);progress(s);console.log('PASS',mode,s);};
const write=(ok:boolean,error?:unknown)=>{if(reportWritten)return;reportWritten=true;const data={ok,mode,checks,results,mainFetchAttempts,outgoing,blockedHttp,inferenceCreated,pickerCalls:pickerCalls(),electron:process.versions.electron,...(ok?{}:{error:safe(error)})};fs.writeFileSync(reportPath,JSON.stringify(data,null,2),{flag:'wx'});console.log('QA_HOST_RESULT',JSON.stringify(data));};
const tick=(ms=50)=>new Promise<void>(r=>setTimeout(r,ms));
const js=<T>(code:string):Promise<T>=>{assert(mainWindow&&!mainWindow.isDestroyed());return mainWindow.webContents.executeJavaScript(code) as Promise<T>;};
const state=()=>js<LocalAssistantState>('window.timor.assistant.state()');
async function wait<T>(label:string,fn:()=>Promise<T>,accept:(v:T)=>boolean,ms=20000):Promise<T>{const deadline=Date.now()+ms;while(Date.now()<deadline){const v=await fn();if(accept(v))return v;await tick();}throw Error('Timed out: '+label);}
const text=()=>js<string>('document.body.innerText');
const has=(word:string)=>wait('visible UI label '+word,text,v=>v.includes(word));
const click=async(label:string)=>{
 const query=`(()=>{const q=${JSON.stringify(label)};return [...document.querySelectorAll('button')].find(x=>(x.getAttribute('aria-label')===q||x.textContent.trim()===q)&&!x.disabled);})()`;
 await wait('enabled UI button '+label,()=>js<boolean>(`Boolean(${query})`),Boolean);
 const clicked=await js<boolean>(`(()=>{const b=${query};if(!b)return false;b.click();return true;})()`);assert(clicked,'Missing enabled UI button '+label);
};
const disabled=(label:string)=>js<boolean>(`(()=>{const q=${JSON.stringify(label)};const b=[...document.querySelectorAll('button')].find(x=>x.textContent.trim()===q);return Boolean(b&&b.disabled);})()`);
async function edit(selector:string,value:string){const ok=await js<boolean>(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});if(!e)return false;const proto=e instanceof HTMLTextAreaElement?HTMLTextAreaElement.prototype:HTMLInputElement.prototype;Object.getOwnPropertyDescriptor(proto,'value').set.call(e,${JSON.stringify(value)});e.dispatchEvent(new Event('input',{bubbles:true}));return true;})()`);assert(ok,'Missing synthetic form field');}
async function deny(expr:string,match:RegExp){const result=await js<string>(`Promise.resolve().then(()=>${expr}).then(()=> 'unexpected-success',e=>String(e.message))`);assert.notEqual(result,'unexpected-success');assert.match(result,match);}
async function accountOn(){await click('Synthetic sign in');await has('synthetic-ready');await wait('assistant bubble',()=>js<boolean>('!!document.querySelector("button[aria-label=\\"Открыть локального помощника\\"]")'),Boolean);await click('Открыть локального помощника');await has('Включить и проверить устройство');await click('Включить и проверить устройство');await wait('explicit enable and calibration',state,s=>s.enabled&&!s.busy&&s.calibration!==null);await has('Базовый помощник');await has('Qwen 2.5 0.5B · Q3_K_M');}
function verifyNoMutation(){assert.equal(fs.readFileSync(metadata,'utf8'),originalMeta);assert.deepEqual(stamp(metadata),metaBefore);assert.deepEqual(stamp(modelPath),modelBefore);assert(!fs.existsSync(path.join(paths.dataDir,'assistant-temp')));assert(!fs.existsSync(path.join(paths.dataDir,'assistant-ram-journal.json')));assert(!fs.existsSync(path.join(paths.dataDir,'assistant-models',model.file)));}
function receipt(failed:boolean){const r=takeQaRunnerOutcome();assert(r&&r.failed===failed&&r.closed&&r.boundaryClosed&&r.receipt.opened&&r.receipt.closed&&r.receipt.volume==='system'&&r.receipt.closeMs!==null);if(!failed)assert(r.receipt.full);verifyNoMutation();return r;}
app.on('window-all-closed',()=>undefined);
app.on('before-quit',()=>{if(!reportWritten)write(false,Error('Unexpected fixture exit'));});
process.on('uncaughtException',e=>{try{write(false,e);}finally{app.exit(1);}});
process.on('unhandledRejection',e=>{try{write(false,e);}finally{app.exit(1);}});
async function run(){
 assert.equal(await shaFile(modelPath),model.sha256);await app.whenReady();
 session.defaultSession.webRequest.onBeforeRequest({urls:['http://*/*','https://*/*']},(_d,cb)=>{blockedHttp++;cb({cancel:true});});
 session.defaultSession.webRequest.onBeforeSendHeaders({urls:['http://*/*','https://*/*']},(d,cb)=>{outgoing++;cb({requestHeaders:d.requestHeaders});});
 const host=mode==='default'?stock:gated;host.registerLocalAssistant(()=>mainWindow);
 mainWindow=new BrowserWindow({show:false,width:1000,height:850,webPreferences:{preload:path.join(__dirname,'../preload/index.js'),contextIsolation:true,nodeIntegration:false,sandbox:true,webSecurity:true,backgroundThrottling:false,devTools:false}});
 host.bindLocalAssistantWindow(mainWindow);
 mainWindow.webContents.setWindowOpenHandler(()=>({action:'deny'}));mainWindow.webContents.on('will-navigate',e=>e.preventDefault());
 await mainWindow.loadFile(path.join(__dirname,'../renderer/host.html'));mainWindow.show();
 app.on('browser-window-created',(_e,w)=>{
  if(w===mainWindow)return;inferenceCreated++;inferenceWindows.add(w);w.once('closed',()=>inferenceWindows.delete(w));const prefs=w.webContents.getLastWebPreferences();assert(prefs?.sandbox===true&&prefs.contextIsolation===true&&prefs.nodeIntegration===false&&!prefs.preload);
  w.webContents.session.webRequest.onBeforeSendHeaders({urls:['http://*/*','https://*/*']},(d,cb)=>{outgoing++;cb({requestHeaders:d.requestHeaders});});
 });
 assert(await js<boolean>("typeof window.timor.assistant.state==='function'&&typeof require==='undefined'"));
 await has('signed-out');assert(await js<boolean>('!document.querySelector(".local-ai-dock")'));let initial=await state();assert(!initial.enabled&&!initial.model&&!initial.managedDownloadReady&&!initial.mutationReady);assert.equal(initial.modelRuntimeReady,mode==='active');
 await deny(`window.timor.assistant.pickModel('${model.sha256}')`,/отключён|скрыто/);assert.equal(inferenceCreated,0);
 mark('stock preload IPC, signed-out synthetic UI hidden, explicit opt-in required; all source gates false');
 await accountOn();assert.equal(inferenceCreated,0);assert.equal(pickerCalls(),0);assert((await state()).model===null);
 await deny("window.timor.assistant.downloadModel('qwen-q3')",/проверку Windows|Автоматическая загрузка/);await wait('disabled managed button',()=>disabled('Ручной выбор'),Boolean);mark('actual Dock enable/calibration no automatic inference; managed download disabled before dialog');
 // Expand optional section for real DOM controls.
 await js('document.querySelector("details.local-ai-optional")?.setAttribute("open","")');
 if(mode==='default'){
  await wait('disabled stock picker',()=>disabled('Выбрать готовый официальный Q3'),Boolean);
  await deny(`window.timor.assistant.pickModel('${model.sha256}')`,/проверку Windows/);
  await deny(`window.timor.assistant.propose('${instance}','Установи ОЗУ до 3072 МБ',true)`,/проверку Windows/);
  assert.equal(pickerCalls(),0);assert.equal(inferenceCreated,0);verifyNoMutation();mark('unmodified host runtime gate refuses picker and model inference via real preload');
 }else{
  await deny("window.timor.assistant.pickModel('0'.repeat(64))",/точная официальная/);assert.equal(pickerCalls(),0);
  armQaModelPicker(mainWindow);await click('Выбрать готовый официальный Q3');await wait('manual selection verified',state,s=>!!s.model&&!s.busy,30000);await has('Файл выбран и проверен');assert.equal(pickerCalls(),1);assert.equal(inferenceCreated,0);mark('actual manual picker button click and exact digest IPC; synthetic picker response, real read-only verification, no automatic inference');
  const facts=await js<LocalAssistantFacts>(`window.timor.assistant.facts('${instance}')`);assert.equal(facts.ramMb,2048);assert(assistantRamLimit(facts.hardware)>=3072,'host hardware budget cannot admit tested 3072 MB');
  await edit('textarea[placeholder="Установи ОЗУ до 4096 МБ"]','Установи ОЗУ до 3072 МБ');resetQaRunnerOutcome();await click('Проверить точный запрос Qwen');await has('2048 → 3072 МБ');await has('локальная модель подтвердила введённый объём');assert(await disabled('Применить'));assert.equal(inferenceCreated,1);const firstReceipt=receipt(false);results.push({mode:'ram-ui',exact:true,descriptorClosed:firstReceipt.receipt.closed});verifyNoMutation();
  await deny(`window.timor.assistant.apply('${instance}','synthetic-token')`,/проверку Windows/);mark('actual UI real Qwen validated proposal 2048→3072; Apply disabled and backend refuses; metadata unchanged');
  // Next real run STOP via actual UI button. An overlapping IPC request while original is busy must be refused;
  // then actual STOP click, no extra inference window or late offer.
  await click('Отмена');await wait('previous offer cleared',state,s=>!s.busy&&!s.settling);
  resetQaRunnerOutcome();const beforeCancel=inferenceCreated;
  let stopDone:Promise<string>|null=null;
  const onCancel=(_e:Electron.Event,w:BrowserWindow)=>{if(w===mainWindow)return;w.webContents.once('did-finish-load',()=>{setTimeout(()=>{stopDone=(async()=>{const denied=await js<string>(`window.timor.assistant.propose('${instance}','Установи ОЗУ до 3072 МБ',true).then(()=> 'unexpected-success',e=>String(e.message))`);await click('Стоп');return denied;})();},30);});};
  app.on('browser-window-created',onCancel);try{
   await click('Проверить точный запрос Qwen');await wait('STOP triggered',async()=>stopDone!==null,Boolean,30000);
   const denial=await stopDone!;assert.match(denial,/занят|Предыдущая локальная модель|останов/);
   await wait('real host drain finished',state,s=>!s.busy&&!s.settling,30000);
  }finally{app.off('browser-window-created',onCancel);}
  assert.equal(inferenceCreated,beforeCancel+1);const stopReceipt=receipt(true);assert.equal(inferenceWindows.size,0);assert(!(await text()).includes('Предлагаемое изменение'));results.push({mode:'stop-ui',descriptorClosed:stopReceipt.receipt.closed,overlapDenied:true});mark('actual Dock STOP and overlapping IPC rejected; descriptor closes, no late offer');
  // Real stock failure registry and baseline then explicit model diagnosis.
  const failureId=assistantFailures.record('launch',instance,['UnsupportedClassVersionError'],1);
  await edit('input[aria-label="Synthetic failure id"]',failureId);await click('Разобрать сбой локально');await has('Разбор по проверенным правилам');assert.equal(inferenceCreated,beforeCancel+1);
  await js('document.querySelector("details.local-ai-optional")?.setAttribute("open","")');
  resetQaRunnerOutcome();await click('Повторить анализ локальной моделью');await has('Возможная причина по локальной модели');await has('UnsupportedClassVersionError');const diagReceipt=receipt(false);results.push({mode:'diagnosis-ui',exact:true,descriptorClosed:diagReceipt.receipt.closed});mark('actual fixed-marker UI baseline then explicit real Qwen diagnosis after STOP, closed source');
  await click('Вернуться к помощнику');await wait('return idle',state,s=>!s.busy&&!s.settling);
  await js('document.querySelector("details.local-ai-optional")?.setAttribute("open","")');
  resetQaRunnerOutcome();await click('Проверить точный запрос Qwen');await has('2048 → 3072 МБ');assert(await disabled('Применить'));const lastReceipt=receipt(false);results.push({mode:'repeat-ram-ui',exact:true,descriptorClosed:lastReceipt.receipt.closed});
  await click('Synthetic sign out');await has('signed-out');await wait('account reset',state,s=>!s.enabled&&!s.model&&!s.busy);assert(await js<boolean>('!document.querySelector(".local-ai-dock")'));await deny(`window.timor.assistant.propose('${instance}','Установи ОЗУ до 3072 МБ',true)`,/отключён|скрыто/);
  await accountOn();const fresh=await state();assert(fresh.enabled&&!fresh.model);await deny(`window.timor.assistant.diagnose('${failureId}',true)`,/устарел/);assert.equal(inferenceCreated,beforeCancel+3);mark('actual account boundary reset clears volatile model/offer/failure; next synthetic account needs new pick');
 }
 verifyNoMutation();assert.equal(await shaFile(modelPath),model.sha256);assert.equal(mainFetchAttempts,0);assert.equal(outgoing,0);assert.equal(inferenceWindows.size,0);mark('exact official source and synthetic instance unchanged; no stage, journal, managed model or network sends');
}
void run().then(()=>{write(true);app.exit(0);},err=>{write(false,err);app.exit(1);});
