/** Prepare/run an isolated, unpacked Windows Electron QA application. Never a release. */
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { build } from 'esbuild';
import { buildDefine } from '../build-info.mjs';
import { windowsCleanupDefine } from '../windows-cleanup-assembly.mjs';
const require=createRequire(import.meta.url);
const asar=require('@electron/asar');
const SHA='270cba1bd5109f42d03350f60406024560464db173c0e387d91f0426d3bd256d';
const SIZE=1185376;
const args=process.argv.slice(2),prepareOnly=args.length===1&&args[0]==='--prepare-only',curated=args.length===1&&args[0]==='--managed-qwen';
assert.ok(prepareOnly||curated||(args.length===2&&args[0]==='--model'),'usage: node scripts/qa-assistant/package.mjs --prepare-only | --model <pinned fixture> | --managed-qwen');
if(!prepareOnly){assert.equal(process.platform,'win32','packaged runtime QA only runs on Windows');assert.equal(process.arch,'x64','fixture matches production Windows x64 target');}
const root=path.resolve(import.meta.dirname,'../..');
const stage=await fs.mkdtemp(path.join(os.tmpdir(),'timor-assistant-package-qa-'));
let report;
try{
 const content=path.join(stage,'content'),out=path.join(stage,'app.asar');
 const renderer=path.join(content,'dist','renderer'),main=path.join(content,'dist','main'),preload=path.join(content,'dist','preload');
 await Promise.all([renderer,main,preload,path.join(renderer,'assets'),path.join(content,'build')].map(p=>fs.mkdir(p,{recursive:true})));
 const source=path.join(root,'dist','renderer');
 const names=(await fs.readdir(path.join(source,'assets'))).filter(n=>/^(?:assistant|assistantCrash|modulepreload-polyfill|wllama)-[A-Za-z0-9_-]+\.(?:js|wasm)$/.test(n));
 assert.equal(names.filter(n=>/^assistant-.+\.js$/.test(n)).length,1,'real built assistant module');
 assert.equal(names.filter(n=>/^wllama-.+\.wasm$/.test(n)).length,1,'real built WASM');
 const html=await fs.readFile(path.join(source,'assistant-inference.html'),'utf8');
 for(const match of html.matchAll(/(?:src|href)="\.\/assets\/([^\"]+)"/g))assert.ok(names.includes(match[1]),'all inference HTML assets in local package');
 await fs.copyFile(path.join(source,'assistant-inference.html'),path.join(renderer,'assistant-inference.html'));
 for(const n of names)await fs.copyFile(path.join(source,'assets',n),path.join(renderer,'assets',n));
 await fs.copyFile(path.join(root,'dist','preload','index.js'),path.join(preload,'index.js'));
 await fs.copyFile(path.join(root,'build','icon.png'),path.join(content,'build','icon.png'));
 await fs.writeFile(path.join(renderer,'qa-index.html'),'<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; object-src \'none\'; base-uri \'none\'; form-action \'none\'"><title>Timor Assistant QA fixture</title><p>Isolated local QA. No sign-in or network.</p>');
 const prod=JSON.parse(await fs.readFile(path.join(root,'package.json'),'utf8'));
 await fs.writeFile(path.join(content,'package.json'),JSON.stringify({name:'timor-assistant-packaged-qa',productName:'Timor Assistant QA',version:prod.version,private:true,main:'dist/main/index.js'}));
 // Bundled QA entry is separate from the production dist; real tested modules are imported.
 await build({bundle:true,platform:'node',target:'node20',format:'cjs',sourcemap:false,external:['electron'],define:{...buildDefine,...await windowsCleanupDefine()},entryPoints:[path.join(root,'scripts','qa-assistant','main.ts')],outfile:path.join(main,'index.js'),logLevel:'warning'});
 await asar.createPackage(content,out);
 const archiveEntries=asar.listPackage(out).map(x=>x.replaceAll('\\','/'));
 assert.ok(archiveEntries.includes('/dist/main/index.js')&&archiveEntries.includes('/dist/preload/index.js')&&archiveEntries.includes('/dist/renderer/assistant-inference.html'));
 assert.ok(!archiveEntries.some(x=>/\.(?:gguf|key|pem)$/i.test(x)||x.includes('node_modules')||x.includes('firebase.json')),'no weights, production profile or credentials archived');
 // Assert the package really stores byte-identical built inference assets, not a mock.
 for(const name of names){const body=asar.extractFile(out,path.join('dist','renderer','assets',name));assert.deepEqual(body,await fs.readFile(path.join(source,'assets',name)));}
 console.log('Prepared QA-only ASAR with',names.length,'real local runtime assets;', (await fs.stat(out)).size,'bytes. No weights.');
 if(prepareOnly){console.log('Prepare-only fixture passed; no app executed.');}
 else{
  const model=curated?'':path.resolve(args[1]);
  if(!curated){const stat=await fs.lstat(model);assert.ok(stat.isFile()&&!stat.isSymbolicLink()&&stat.size===SIZE,'pinned public test fixture only');assert.equal(createHash('sha256').update(await fs.readFile(model)).digest('hex'),SHA);}
  // Reuse the locked, locally installed Electron Windows distribution. This is equivalent
  // to an unpacked packaged runtime layout (renamed exe + resources/app.asar), not the
  // developer `electron .` path, no installer/signing/publish steps or production output.
  const installed=require('electron');assert.ok(typeof installed==='string'&&path.basename(installed).toLowerCase()==='electron.exe');
  const runtime=path.join(stage,'runtime');await fs.cp(path.dirname(installed),runtime,{recursive:true});
  const exe=path.join(runtime,'TimorAssistantQa.exe');await fs.rename(path.join(runtime,'electron.exe'),exe);
  const resources=path.join(runtime,'resources');await fs.mkdir(resources,{recursive:true});
  await fs.rm(path.join(resources,'default_app.asar'),{force:true});await fs.copyFile(out,path.join(resources,'app.asar'));
  const privateRoot=path.join(stage,'private');const home=path.join(privateRoot,'home');const temp=path.join(privateRoot,'temp');
  const roaming=path.join(home,'AppData','Roaming'),local=path.join(home,'AppData','Local');
  await Promise.all([temp,roaming,local].map(p=>fs.mkdir(p,{recursive:true})));
  const reportPath=path.join(stage,'result.json');
  // Minimal environment: do not inherit credentials, GitHub tokens, user paths, launch args or dev server settings.
  const env={};for(const key of ['SystemRoot','WINDIR','PATH','PATHEXT','COMSPEC','ProgramData','ProgramFiles','ProgramFiles(x86)','PROCESSOR_ARCHITECTURE'])if(process.env[key])env[key]=process.env[key];
  Object.assign(env,{TEMP:temp,TMP:temp,HOME:home,USERPROFILE:home,APPDATA:roaming,LOCALAPPDATA:local,TIMOR_ASSISTANT_QA:'1',TIMOR_ASSISTANT_QA_MODEL:model,TIMOR_ASSISTANT_QA_CURATED:curated?'1':'0',TIMOR_ASSISTANT_QA_REPORT:reportPath});
  const result=await new Promise((resolve,reject)=>{
   const child=spawn(exe,[],{cwd:runtime,env,stdio:'inherit',windowsHide:false});const timer=setTimeout(()=>{
    // Only the PID of this newly spawned QA executable, never other Electron processes.
    if(child.pid){const kill=spawn(path.join(env.SystemRoot??env.WINDIR,'System32','taskkill.exe'),['/PID',String(child.pid),'/T','/F'],{env,stdio:'ignore',windowsHide:true});kill.once('error',()=>child.kill());}else child.kill();
    reject(new Error('packaged QA timeout'));
   },curated?720000:510000); // QA wall clock only; child fixture retains its own 480s bound.
   child.once('error',e=>{clearTimeout(timer);reject(e)});child.once('exit',(code,signal)=>{clearTimeout(timer);resolve({code,signal})});
  });
  report=JSON.parse(await fs.readFile(reportPath,'utf8'));console.log(JSON.stringify(report,null,2));
  assert.equal(result.code,0,'Windows packaged fixture exit');assert.equal(report.ok,true,'Windows packaged fixture report');for(const name of ['native parent junction refused; disabled startup leaves unrelated files intact','disabled Q4 is not downloadable','disabled Q6 is not downloadable'])assert.ok(report.checks.includes(name),name);assert.ok(report.checks.length>=(curated?21:31),'all intended checks ran');
  if(curated){for(const name of ['managed explicit consent; live pinned Qwen transfer started','managed download continues while native window minimized','managed partial persisted; actual resume requested exact byte offset','managed Qwen size and independent SHA256 verified; disabled user files retained','real Qwen local GGUF diagnostic inference; no HTTP(S), no repair','managed selection reopens verified cache without network'])assert.ok(report.checks.includes(name),name);}
  else for(const name of ['synthetic unknown crash and archive import are read-only and sanitized','actual local model failure analysis is sanitized read-only with safe fallback','disable/account boundary clears prior failure IDs and model','native bounded calibration selects only catalog IDs without downloading or hardware fingerprint','unlisted model URL rejected before network'])assert.ok(report.checks.includes(name),name);
 }
}finally{
 // New private staging only. No user appData or selected source model touched.
 await fs.rm(stage,{recursive:true,force:true,maxRetries:5,retryDelay:200}).catch(e=>console.warn('Could not fully remove temporary QA staging:',e.message));
}
