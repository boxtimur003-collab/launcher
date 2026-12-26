/** Two independent synthetic contexts, same exact native helper/trace/command,
 * same sanitized env shape and same copied runtime cwd. No retries or model. */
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
import {buildDedicated} from './build-dedicated.mjs';
const require=createRequire(import.meta.url),asar=require('@electron/asar');
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..'),args=process.argv.slice(2),prepare=args.length===1&&args[0]==='--prepare-only';
assert(prepare||args.length===2&&args[0]==='--runtime');if(!prepare)assert(process.platform==='win32'&&process.arch==='x64');
const hashFile=async(p)=>{const h=createHash('sha256');for await(const chunk of createReadStream(p))h.update(chunk);return h.digest('hex');};
const tmp=await fs.realpath(os.tmpdir()),runnerRoot=prepare?tmp:await fs.realpath(process.env.RUNNER_TEMP??'');
const within=(root,p)=>{const r=path.relative(root,p);return r!==''&&r!=='..'&&!r.startsWith('..'+path.sep)&&!path.isAbsolute(r);};if(!prepare)assert(within(runnerRoot,tmp));
const stage=await fs.mkdtemp(path.join(tmp,'assistant-context-diag-')),content=path.join(stage,'content'),entry=path.join(content,'index.cjs'),archive=path.join(stage,'fixture.asar');
await fs.mkdir(content);await fs.writeFile(path.join(content,'package.json'),JSON.stringify({name:'timor-assistant-context-diagnostic',version:'1.0.0',private:true,main:'index.cjs'}));
const helper=prepare?null:await buildDedicated(stage);const define={__TIMOR_QA_DEDICATED_HELPER_SHA256__:JSON.stringify(helper?.digest??''),__TIMOR_ASSISTANT_CLEANUP_ASSEMBLY__:JSON.stringify(''),__TIMOR_ASSISTANT_CLEANUP_ASSEMBLY_SHA256__:JSON.stringify('')};
const compiled=await build({entryPoints:[path.join(root,'qa-diagnostic','native-main.ts')],bundle:true,format:'cjs',platform:'node',target:'node20',external:['electron'],define,outfile:entry,metafile:true});
assert(Object.keys(compiled.metafile.inputs).every(p=>!/(?:firebase|updater|vpn|help|store\.ts|ipc\.ts|localAssistantRunner|instances\.ts|windowsCleanupNative)/i.test(p)),'Unexpected production integration');
await asar.createPackage(content,archive);assert.deepEqual(asar.listPackage(archive).map(x=>x.replaceAll('\\','/')).sort(),['/index.cjs','/package.json']);
console.log('Synthetic diagnostic only ASAR',await hashFile(archive));if(prepare){console.log('PREPARE_ONLY_NO_NATIVE_EXECUTION');process.exit(0);}
const runtimeSource=await fs.realpath(path.resolve(args[1]));assert(within(runnerRoot,runtimeSource));const original=path.join(runtimeSource,'electron.exe'),runtime=path.join(stage,'runtime');const st=await fs.lstat(original);assert(st.isFile()&&!st.isSymbolicLink());
await fs.cp(runtimeSource,runtime,{recursive:true,errorOnExist:true,force:false});const exe=path.join(runtime,'TimorAssistantDiag.exe');await fs.rename(path.join(runtime,'electron.exe'),exe);assert.equal(await hashFile(exe),await hashFile(original));const resources=path.join(runtime,'resources'),defaultApp=path.join(resources,'default_app.asar');if((await fs.lstat(defaultApp)).isFile())await fs.unlink(defaultApp);await fs.copyFile(archive,path.join(resources,'app.asar'),(await import('node:fs')).constants.COPYFILE_EXCL);assert(helper);const helperPath=path.join(resources,'TimorAssistantCleanup.exe');await fs.copyFile(helper.output,helperPath,(await import('node:fs')).constants.COPYFILE_EXCL);assert.equal(await hashFile(helperPath),helper.digest);
const outcomes=[];
for(const mode of ['node-sanitized','electron-sanitized']){
 const caseDir=path.join(stage,mode),privateRoot=path.join(caseDir,'private'),home=path.join(privateRoot,'home'),temp=path.join(privateRoot,'temp'),roaming=path.join(home,'AppData','Roaming'),local=path.join(home,'AppData','Local');
 for(const p of [temp,roaming,local])await fs.mkdir(p,{recursive:true});const report=path.join(caseDir,'result.json'),env={};
 // The exact same restricted set as V7, with both profiles synthetic.
 for(const k of ['SystemRoot','WINDIR','PATH','PATHEXT','COMSPEC','ProgramData','ProgramFiles','ProgramFiles(x86)','PROCESSOR_ARCHITECTURE'])if(process.env[k])env[k]=process.env[k];
 Object.assign(env,{TEMP:temp,TMP:temp,HOME:home,USERPROFILE:home,APPDATA:roaming,LOCALAPPDATA:local,ASSISTANT_DIAG_STAGE:caseDir,ASSISTANT_DIAG_RUNNER_TEMP:runnerRoot,ASSISTANT_DIAG_MODE:mode,ASSISTANT_DIAG_REPORT:report});
 console.log('QA_CONTEXT_START',mode);const executable=mode==='node-sanitized'?process.execPath:exe,argv=mode==='node-sanitized'?[entry]:[];
 const result=await new Promise((ok,fail)=>{const child=spawn(executable,argv,{cwd:runtime,env,stdio:'inherit',windowsHide:false});let settled=false;const complete=(error,value)=>{if(settled)return;settled=true;clearTimeout(timer);if(error)fail(error);else ok(value);};const timer=setTimeout(()=>{if(child.exitCode===null&&child.signalCode===null&&!child.killed)child.kill();child.unref();complete(Error('Synthetic diagnostic child did not exit within 70s'));},70000);child.once('error',e=>complete(e));child.once('exit',(code,signal)=>complete(null,{code,signal}));});
 const j=JSON.parse(await fs.readFile(report,'utf8'));assert.equal(result.code,0);assert.equal(j.mode,mode);assert(j.diagnosticCompleted&&j.gatesFalse&&j.sentinelIntact&&j.nativeCalls===1&&j.disposed&&j.stagedAbsent&&j.malformedRefused);outcomes.push(j);
}
console.log('QA_NATIVE_CONTEXT_COMPARISON',JSON.stringify(outcomes));assert.equal(outcomes.length,2);
console.log("QA_DEDICATED_NATIVE_PASS"); // Model-free only, not product release proof. No retries.
