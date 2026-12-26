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
const tmp=await fs.realpath(os.tmpdir()),stage=await fs.mkdtemp(path.join(tmp,'qwen-native-fixture-'));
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
const result=await build({bundle:true,platform:'node',target:'node20',format:'cjs',sourcemap:false,external:['electron'],entryPoints:[path.join(root,'qwen-qa','native-main.ts')],outfile:path.join(main,'index.js'),metafile:true});
assert(Object.keys(result.metafile.inputs).every(p=>!/(?:firebase|updater|vpn|help|store\.ts|ipc\.ts|instances\.ts|windowsCleanupNative)/i.test(p)),'Unexpected production integration in fixture');
await asar.createPackage(content,out);
const archiveEntries=asar.listPackage(out).map(x=>x.replaceAll('\\','/'));
const expected=['/dist','/dist/main','/dist/main/index.js','/dist/renderer','/dist/renderer/assistant-inference.html','/dist/renderer/assets',...names.map(n=>'/dist/renderer/assets/'+n),'/package.json'].sort();
assert.deepEqual(archiveEntries.sort(),expected);
for(const n of names)assert.deepEqual(asar.extractFile(out,path.join('dist','renderer','assets',n)),await fs.readFile(path.join(source,'assets',n)));
console.log('QA-only ASAR, exact product inference assets, no production app/preload/model:',(await fs.stat(out)).size,'bytes; SHA',await hashFile(out));
if(!prepare){
 const runtimeSource=await fs.realpath(path.resolve(args[1])),model=await fs.realpath(path.resolve(args[3]));
 const m=await fs.lstat(model);assert(m.isFile()&&!m.isSymbolicLink()&&m.nlink===1&&m.size===432041824);
 assert.equal(await hashFile(model),'590d2479d401db206fe12a4562294d2de6211e06338a6e34fbad64b32f1469d0');
 // Workflow independently verified the upstream zipped runtime before extraction.
 const original=path.join(runtimeSource,'electron.exe'),runtime=path.join(stage,'runtime');
 const st=await fs.lstat(original);assert(st.isFile()&&!st.isSymbolicLink());
 await fs.cp(runtimeSource,runtime,{recursive:true,errorOnExist:true,force:false});
 const exe=path.join(runtime,'TimorQwenNativeQa.exe');await fs.rename(path.join(runtime,'electron.exe'),exe);
 assert.equal(await hashFile(exe),await hashFile(original));
 const resources=path.join(runtime,'resources');assert((await fs.lstat(resources)).isDirectory());
 const defaultApp=path.join(resources,'default_app.asar');if((await fs.lstat(defaultApp)).isFile())await fs.unlink(defaultApp); // our copied disposable runtime only
 await fs.copyFile(out,path.join(resources,'app.asar'),(await import('node:fs')).constants.COPYFILE_EXCL);
 const privateRoot=path.join(stage,'private'),home=path.join(privateRoot,'home'),temp=path.join(privateRoot,'temp');
 const roaming=path.join(home,'AppData','Roaming'),local=path.join(home,'AppData','Local');
 for(const p of [temp,roaming,local])await fs.mkdir(p,{recursive:true});
 const report=path.join(stage,'result.json'),env={};
 for(const k of ['SystemRoot','WINDIR','PATH','PATHEXT','COMSPEC','ProgramData','ProgramFiles','ProgramFiles(x86)','PROCESSOR_ARCHITECTURE'])if(process.env[k])env[k]=process.env[k];
 Object.assign(env,{TEMP:temp,TMP:temp,HOME:home,USERPROFILE:home,APPDATA:roaming,LOCALAPPDATA:local,QWEN_NATIVE_QA:'1',QWEN_NATIVE_QA_STAGE:stage,QWEN_NATIVE_QA_MODEL:model,QWEN_NATIVE_QA_REPORT:report});
 const result=await new Promise((ok,fail)=>{
   const child=spawn(exe,[],{cwd:runtime,env,stdio:'inherit',windowsHide:false});
   const timer=setTimeout(()=>{child.kill();fail(Error('QA child timeout'));},360000);
   child.once('error',e=>{clearTimeout(timer);fail(e);});child.once('exit',(code,signal)=>{clearTimeout(timer);ok({code,signal});});
 });
 let j;try{j=JSON.parse(await fs.readFile(report,'utf8'));}catch{
   let progress=null;try{progress=JSON.parse(await fs.readFile(path.join(stage,'progress.json'),'utf8'));}catch{}
   console.error(JSON.stringify({childExit:result,progress,missingFinalReport:true}));
   throw Error('Electron child exited before final native QA report');
 }
 console.log(JSON.stringify({childExit:result,report:j},null,2));assert.equal(result.code,0);assert.equal(j.ok,true);assert.equal(j.electron,'44.12.2');assert.equal(j.canaryHits,0);assert.equal(j.outgoing,0);
 assert(j.results.filter(x=>x.mode==='ram'&&x.exact).length===2);assert(j.results.some(x=>x.mode==='diagnosis'&&x.exact));assert(j.results.some(x=>x.mode==='cancel'&&x.ownedTempRetained));
 // Leave all QA profile/retained model copies inert in the ephemeral hosted runner; no artifact upload or path sweeping.
}else console.log('Prepare-only completed; no Windows app execution or model loading.');
