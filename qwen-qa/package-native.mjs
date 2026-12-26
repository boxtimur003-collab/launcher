/** Build and run only a stand-alone QA ASAR on the official verified Windows runtime. */
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {createReadStream} from 'node:fs';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import path from 'node:path';
import os from 'node:os';
import {fileURLToPath} from 'node:url';
import {spawn} from 'node:child_process';
import {build} from 'esbuild';
const require=createRequire(import.meta.url),asar=require('@electron/asar');
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const args=process.argv.slice(2),prepare=args.length===1&&args[0]==='--prepare-only';
assert(prepare||args.length===4&&args[0]==='--runtime'&&args[2]==='--model');
if(!prepare)assert(process.platform==='win32'&&process.arch==='x64');
const hashFile=async(p)=>{const h=createHash('sha256');for await(const chunk of createReadStream(p))h.update(chunk);return h.digest('hex');};
const tmp=await fs.realpath(os.tmpdir());
const runnerRoot=prepare?tmp:await fs.realpath(process.env.RUNNER_TEMP??'');
const within=(root,p)=>{const rel=path.relative(root,p);return rel!==''&&rel!=='..'&&!rel.startsWith('..'+path.sep)&&!path.isAbsolute(rel)};
if(!prepare)assert(within(runnerRoot,tmp),'QA temp must be scoped under hosted RUNNER_TEMP');
const stage=await fs.mkdtemp(path.join(tmp,'qwen-native-fixture-'));
const content=path.join(stage,'content'),out=path.join(stage,'fixture.asar');
const renderer=path.join(content,'dist','renderer'),main=path.join(content,'dist','main');
await fs.mkdir(path.join(renderer,'assets'),{recursive:true});await fs.mkdir(main,{recursive:true});
const source=path.join(root,'dist','renderer'),names=await fs.readdir(path.join(source,'assets'));
assert.equal(names.length,2);
assert.equal(names.filter(n=>/^assistant-.+\.js$/.test(n)).length,1);assert.equal(names.filter(n=>/^wllama-.+\.wasm$/.test(n)).length,1);
const html=await fs.readFile(path.join(source,'assistant-inference.html'),'utf8');
for(const m of html.matchAll(/(?:src|href)="\.\/assets\/([^"]+)"/g))assert(names.includes(m[1]));
await fs.copyFile(path.join(source,'assistant-inference.html'),path.join(renderer,'assistant-inference.html'));
for(const n of names)await fs.copyFile(path.join(source,'assets',n),path.join(renderer,'assets',n));
await fs.writeFile(path.join(content,'package.json'),JSON.stringify({name:'timor-qwen-native-fixture',productName:'Timor Qwen native fixture',version:'1.0.0',private:true,main:'dist/main/index.js'}));
// Hosted-only conventional temp on the actual system volume. Never use an
// arbitrary folder or inspect existing profile files. Only lstat/realpath of
// the exact directory chain, mkdir a unique child, then one exclusive copy.
const same=(a,b)=>a.toLowerCase()===b.toLowerCase();
async function systemVolumeModel(approvedSource){
 assert(process.env.GITHUB_ACTIONS==='true'&&process.env.RUNNER_ENVIRONMENT==='github-hosted'&&process.env.RUNNER_OS==='Windows','System-drive fixture requires ephemeral GitHub-hosted Windows');
 const system=process.env.SystemRoot,local=process.env.LOCALAPPDATA;
 assert(system&&local&&/^[A-Za-z]:\\/.test(system)&&/^[A-Za-z]:\\/.test(local)&&same(path.resolve(system),system)&&same(path.resolve(local),local)&&same(path.parse(system).root,path.parse(local).root),'Conventional system-drive temp unavailable');
 const temp=path.join(local,'Temp'),root=path.parse(temp).root;
 const sys=await fs.lstat(system,{bigint:true});assert(sys.isDirectory()&&!sys.isSymbolicLink()&&sys.dev!==0n&&same(await fs.realpath(system),system));
 let current=root;
 for(const part of ['',...temp.slice(root.length).split('\\')]){
  if(part)current=path.join(current,part);
  const st=await fs.lstat(current,{bigint:true});
  assert(st.isDirectory()&&!st.isSymbolicLink()&&st.dev===sys.dev&&st.ino!==0n&&same(await fs.realpath(current),current),'Conventional system-volume temp redirected/unavailable');
 }
 const owned=await fs.mkdtemp(path.join(temp,'timor-qwen-system-proof-'));
 const st=await fs.lstat(owned,{bigint:true});assert(st.isDirectory()&&!st.isSymbolicLink()&&st.dev===sys.dev&&same(await fs.realpath(owned),owned)&&same(path.dirname(owned),temp));
 const file=path.join(owned,'qwen2.5-0.5b-instruct-q3_k_m.gguf');
 await fs.copyFile(approvedSource,file,(await import('node:fs')).constants.COPYFILE_EXCL);
 const ml=await fs.lstat(file,{bigint:true});assert(ml.isFile()&&!ml.isSymbolicLink()&&ml.nlink===1n&&ml.dev===sys.dev&&ml.size===432041824n&&same(await fs.realpath(file),file));
 assert.equal(await hashFile(file),'590d2479d401db206fe12a4562294d2de6211e06338a6e34fbad64b32f1469d0');
 assert.equal(await hashFile(approvedSource),'590d2479d401db206fe12a4562294d2de6211e06338a6e34fbad64b32f1469d0');
 console.log('QA_SYSTEM_VOLUME_MODEL_READY',JSON.stringify({sameSystemVolume:true,bytes:Number(ml.size),uniqueOwnedTemp:true,copyOnce:true}));
 return {file,owned};
}
const qaLaunchPlugin={name:'synthetic-unrelated-launch-boundary',setup(b){b.onResolve({filter:/^\.\/launch$/},a=>{assert(/localAssistant(?:-qa)?\.ts$/.test(a.importer));return{path:path.join(root,'src/main/qaHostGuard.ts')};});}};
const result=await build({bundle:true,define:{__TIMOR_ASSISTANT_CLEANUP_ASSEMBLY__:JSON.stringify(''),__TIMOR_ASSISTANT_CLEANUP_ASSEMBLY_SHA256__:JSON.stringify('')},platform:'node',target:'node20',format:'cjs',sourcemap:false,external:['electron'],entryPoints:[path.join(root,'qwen-qa','host-main.ts')],outfile:path.join(main,'index.js'),metafile:true,plugins:[qaLaunchPlugin]});
assert(Object.keys(result.metafile.inputs).every(p=>!/(?:firebase|updater|vpn|help|ipc\.ts|instances\.ts|windowsCleanupNative|launch\.ts)/i.test(p)),'Unexpected production integration in fixture');
const preload=path.join(content,'dist','preload');await fs.mkdir(preload);
const preloadResult=await build({bundle:true,platform:'node',target:'node20',format:'cjs',external:['electron'],entryPoints:[path.join(root,'src/preload/index.ts')],outfile:path.join(preload,'index.js'),metafile:true});assert.deepEqual(Object.keys(preloadResult.metafile.inputs),['src/preload/index.ts']);
const dockPlugin={name:'synthetic-launcher-context',setup(b){b.onResolve({filter:/^\.\.\/store$/},a=>{assert(/LocalAssistantDock\.tsx$/.test(a.importer));return{path:path.join(root,'src/renderer/store-qa.ts')};});}};
const dock=await build({bundle:true,platform:'browser',format:'iife',jsx:'automatic',target:'chrome130',define:{'process.env.NODE_ENV':JSON.stringify('production')},entryPoints:[path.join(root,'qwen-qa','host-renderer.tsx')],outfile:path.join(renderer,'host.js'),metafile:true,plugins:[dockPlugin]});
assert(Object.keys(dock.metafile.inputs).every(p=>!/(?:firebase|social\/Gate|SocialProvider|renderer\/store\.tsx)/i.test(p)));
await fs.writeFile(path.join(renderer,'host.html'),'<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'self\'; style-src \'self\' \'unsafe-inline\'; img-src data:; connect-src \'none\'; base-uri \'none\'; form-action \'none\'"><link rel="stylesheet" href="./host.css"><div id="root"></div><script defer src="./host.js"></script>');
await asar.createPackage(content,out);
const archiveEntries=asar.listPackage(out).map(x=>x.replaceAll('\\','/'));
const expected=['/dist','/dist/main','/dist/main/index.js','/dist/renderer','/dist/renderer/assistant-inference.html','/dist/renderer/host.html','/dist/renderer/host.js','/dist/renderer/host.css','/dist/preload','/dist/preload/index.js','/dist/renderer/assets',...names.map(n=>'/dist/renderer/assets/'+n),'/package.json'].sort();
assert.deepEqual(archiveEntries.sort(),expected);
for(const n of names)assert.deepEqual(asar.extractFile(out,path.join('dist','renderer','assets',n)),await fs.readFile(path.join(source,'assets',n)));
console.log('QA-only ASAR, exact stock preload and React Dock plus inference assets, no production app/account/embedded model:',(await fs.stat(out)).size,'bytes; SHA',await hashFile(out));
if(!prepare){
 const runtimeSource=await fs.realpath(path.resolve(args[1])),approvedModel=await fs.realpath(path.resolve(args[3]));
 assert(within(runnerRoot,runtimeSource)&&within(runnerRoot,approvedModel),'Runtime/model must be inside hosted RUNNER_TEMP');
 const m=await fs.lstat(approvedModel);assert(m.isFile()&&!m.isSymbolicLink()&&m.nlink===1&&m.size===432041824);
 assert.equal(await hashFile(approvedModel),'590d2479d401db206fe12a4562294d2de6211e06338a6e34fbad64b32f1469d0');
 const systemModel=await systemVolumeModel(approvedModel),model=systemModel.file;
 // Workflow independently verified the upstream zipped runtime before extraction.
 const original=path.join(runtimeSource,'electron.exe'),runtime=path.join(stage,'runtime');
 const st=await fs.lstat(original);assert(st.isFile()&&!st.isSymbolicLink());
 await fs.cp(runtimeSource,runtime,{recursive:true,errorOnExist:true,force:false});
 const exe=path.join(runtime,'TimorQwenNativeQa.exe');await fs.rename(path.join(runtime,'electron.exe'),exe);
 assert.equal(await hashFile(exe),await hashFile(original));
 const resources=path.join(runtime,'resources');assert((await fs.lstat(resources)).isDirectory());
 const defaultApp=path.join(resources,'default_app.asar');if((await fs.lstat(defaultApp)).isFile())await fs.unlink(defaultApp); // our copied disposable runtime only
 await fs.copyFile(out,path.join(resources,'app.asar'),(await import('node:fs')).constants.COPYFILE_EXCL);
 const outcomes=[];
 for(const mode of ['default','active']){
 const privateRoot=path.join(stage,'private',mode),home=path.join(privateRoot,'home'),temp=path.join(privateRoot,'temp');
 const roaming=path.join(home,'AppData','Roaming'),local=path.join(home,'AppData','Local');
 for(const p of [temp,roaming,local])await fs.mkdir(p,{recursive:true});
 const report=path.join(stage,'result-'+mode+'.json'),env={};
 for(const k of ['SystemRoot','WINDIR','PATH','PATHEXT','COMSPEC','ProgramData','ProgramFiles','ProgramFiles(x86)','PROCESSOR_ARCHITECTURE'])if(process.env[k])env[k]=process.env[k];
 Object.assign(env,{TEMP:temp,TMP:temp,HOME:home,USERPROFILE:home,APPDATA:roaming,LOCALAPPDATA:local,QWEN_HOST_QA_MODE:mode,QWEN_NATIVE_QA:'1',QWEN_NATIVE_QA_STAGE:stage,QWEN_NATIVE_QA_MODEL:model,QWEN_NATIVE_QA_SYSTEM_MODEL_ROOT:systemModel.owned,QWEN_NATIVE_QA_REPORT:report,QWEN_NATIVE_QA_RUNNER_TEMP:runnerRoot});
 // Read only the fixture's bounded synthetic checkpoint. No raw paths, prompt text
 // or arbitrary file reads in timeout diagnostics; a torn checkpoint is not retried.
 const readBoundedProgress=async(name='progress.json')=>{
   assert(['progress.json','runner-progress.json'].includes(name));
   let handle;try{
     const filename=path.join(stage,name),before=await fs.lstat(filename);
     if(!before.isFile()||before.isSymbolicLink()||before.nlink!==1||before.size<1||before.size>65536)return null;
     handle=await fs.open(filename,'r');const opened=await handle.stat();
     if(!opened.isFile()||opened.dev!==before.dev||opened.ino!==before.ino||opened.size!==before.size||opened.nlink!==1)return null;
     const bytes=Buffer.alloc(opened.size);let pos=0;while(pos<bytes.length){const {bytesRead}=await handle.read(bytes,pos,bytes.length-pos,pos);if(!bytesRead)return null;pos+=bytesRead;}
     const after=await handle.stat();if(after.size!==opened.size||after.mtimeMs!==opened.mtimeMs)return null;
     const j=JSON.parse(bytes.toString('utf8')),label=v=>typeof v==='string'?v.replace(/[^A-Za-z0-9 _().+:-]/g,'?').slice(0,160):null;
     const count=v=>Number.isSafeInteger(v)&&v>=0&&v<=10000?v:null;
     return {phase:label(j.phase),checks:Array.isArray(j.checks)?j.checks.slice(-12).map(label):[],results:Array.isArray(j.results)?j.results.slice(-8).map(x=>({mode:label(x?.mode),asked:count(x?.asked),exact:typeof x?.exact==='boolean'?x.exact:null,elapsedMs:Number.isSafeInteger(x?.elapsedMs)&&x.elapsedMs>=0?x.elapsedMs:null})):[],canaryHits:count(j.canaryHits),outgoing:count(j.outgoing)};
   }catch{return null;}finally{await handle?.close().catch(()=>undefined);}
 };
 const result=await new Promise((ok,fail)=>{
   const child=spawn(exe,[],{cwd:runtime,env,stdio:'inherit',windowsHide:false});
   let settled=false;const complete=(error,value)=>{if(settled)return;settled=true;clearTimeout(timer);if(error)fail(error);else ok(value);};
   const timer=setTimeout(()=>{
     if(settled)return;settled=true;
     // Only this exact ChildProcess; no PID lookup, taskkill, process-tree search or other process.
     let killRequested=false;
     try{if(child.exitCode===null&&child.signalCode===null&&!child.killed)killRequested=child.kill();}catch{}
     void Promise.all([readBoundedProgress(),readBoundedProgress('runner-progress.json')]).then(([progress,runnerProgress])=>{
       console.error(JSON.stringify({nativeQaTimeout:true,timeoutMs:360000,killRequested,childExitCode:child.exitCode,childSignal:child.signalCode,progress,runnerProgress}));
       child.unref();fail(Error('QA child timeout; inspect bounded synthetic progress'));
     });
   },360000);
   child.once('error',e=>complete(e));child.once('exit',(code,signal)=>complete(null,{code,signal}));
 });
 let j;try{j=JSON.parse(await fs.readFile(report,'utf8'));}catch{
   let progress=null;try{progress=JSON.parse(await fs.readFile(path.join(stage,'progress.json'),'utf8'));}catch{}
   console.error(JSON.stringify({childExit:result,progress,missingFinalReport:true}));
   throw Error('Electron child exited before final native QA report');
 }
 console.log(JSON.stringify({childExit:result,report:j},null,2));assert.equal(result.code,0);assert.equal(j.ok,true);assert.equal(j.mode,mode);assert.equal(j.electron,'44.12.2');assert.equal(j.mainFetchAttempts,0);assert.equal(j.outgoing,0);
 if(mode==='default'){assert.equal(j.inferenceCreated,0);assert.equal(j.pickerCalls,0);assert(j.checks.some(x=>x.includes('unmodified host runtime gate')));}
 else{assert.equal(j.inferenceCreated,4);assert.equal(j.pickerCalls,1);assert.equal(j.results.length,4);assert(j.results.every(x=>x.descriptorClosed));assert(j.results.some(x=>x.mode==='stop-ui'&&x.overlapDenied));assert(j.results.filter(x=>x.mode!=='stop-ui').every(x=>x.exact));assert(j.checks.some(x=>x.includes('account boundary reset')));}
 outcomes.push(j);
 }
 assert.equal(outcomes.length,2);console.log('QA_STOCK_ASSISTANT_HOST_PRELOAD_UI_PASS');
 // The unique fixture temp is left for ephemeral runner teardown; no path sweep, artifact upload or unrelated file deletion.
}else console.log('Prepare-only completed; no Windows app execution or model loading.');
