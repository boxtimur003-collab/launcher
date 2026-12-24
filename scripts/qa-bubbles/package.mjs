import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';
import {spawn,execFileSync} from 'node:child_process';
import {build} from 'esbuild';
const require=createRequire(import.meta.url),asar=require('@electron/asar');
const root=path.resolve(import.meta.dirname,'../..');
const expectedTree='21584cf7e0fc642f80b3de27b5b2f9aae6462a9a';
const expectedProduct='460d7c30a533b338566a0d6fa1c723379a622b43';
const git=(...args)=>execFileSync('git',['-C',root,...args],{encoding:'utf8'}).trim();
assert.equal(git('rev-parse',expectedProduct+'^{tree}'),expectedTree);
git('merge-base','--is-ancestor',expectedProduct,'HEAD');
const files=git('diff','--name-only',expectedProduct,'HEAD').split(String.fromCharCode(10)).map(x=>x.trim()).sort();
assert.deepEqual(files,['.github/workflows/chat-scoped-windows-qa.yml','scripts/qa-bubbles/fixture.tsx','scripts/qa-bubbles/main.mjs','scripts/qa-bubbles/package.mjs']);
assert.equal(git('diff','--name-only','HEAD','--','src','web/assets'),'','Product source must not be modified after checkout');
console.log('Verified exact product tree',expectedTree);
const prepareOnly=process.argv.includes('--prepare-only');
if(!prepareOnly)assert.equal(process.platform,'win32');
const stage=await fs.mkdtemp(path.join(os.tmpdir(),'timor-bubble-qa-'));
try{
 const content=path.join(stage,'content'),out=path.join(stage,'app.asar');
 await fs.mkdir(content,{recursive:true});
 await build({bundle:true,platform:'node',format:'cjs',target:'node20',external:['electron'],entryPoints:[path.join(import.meta.dirname,'main.mjs')],outfile:path.join(content,'main.cjs')});
 await fs.writeFile(path.join(content,'package.json'),JSON.stringify({name:'timor-bubble-native-qa',version:'1.0.0',main:'main.cjs',private:true}));
 await build({bundle:true,platform:'browser',format:'iife',target:'chrome130',entryPoints:[path.join(import.meta.dirname,'fixture.tsx')],outfile:path.join(content,'fixture.js'),jsx:'automatic',loader:{'.webp':'dataurl','.jpg':'dataurl','.png':'dataurl','.woff2':'dataurl'}});
 await fs.writeFile(path.join(content,'fixture.html'),`<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; object-src 'none'"><style>body{margin:0;background:#171b28}.qa-chat{position:absolute;left:100px;top:80px;width:calc(100% - 180px);height:calc(100% - 160px);display:flex;flex-direction:column}.qa-message{position:absolute;right:30px;bottom:40px;padding:12px;background:#374151;color:white;border-radius:12px}</style><link rel="stylesheet" href="fixture.css"><div id="qa-root"></div><script src="fixture.js"></script>`);
 await asar.createPackage(content,out);
 assert.ok(asar.listPackage(out).some(p=>p.endsWith('fixture.js')));
 console.log('Prepared isolated ASAR from exact current StyleFx source, no private profile.');
 if(!prepareOnly){
   const installed=require('electron');assert.equal(path.basename(installed).toLowerCase(),'electron.exe');
   const runtime=path.join(stage,'runtime');await fs.cp(path.dirname(installed),runtime,{recursive:true});
   const exe=path.join(runtime,'TimorBubbleQa.exe');
   await fs.rename(path.join(runtime,'electron.exe'),exe);
   const resources=path.join(runtime,'resources');await fs.mkdir(resources,{recursive:true});
   await fs.rm(path.join(resources,'default_app.asar'),{force:true});await fs.copyFile(out,path.join(resources,'app.asar'));
   const temp=path.join(stage,'private-temp'),home=path.join(stage,'private-home');await fs.mkdir(temp);await fs.mkdir(home);
   const reportPath=path.join(stage,'result.json'),env={};
   for(const k of ['SystemRoot','WINDIR','PATH','PATHEXT','COMSPEC','ProgramData','ProgramFiles','ProgramFiles(x86)','PROCESSOR_ARCHITECTURE'])if(process.env[k])env[k]=process.env[k];
   Object.assign(env,{TEMP:temp,TMP:temp,HOME:home,USERPROFILE:home,APPDATA:home,LOCALAPPDATA:home,TIMOR_BUBBLE_QA_REPORT:reportPath});
   const code=await new Promise((resolve,reject)=>{
    const child=spawn(exe,[],{cwd:runtime,env,stdio:'inherit',windowsHide:false});
    const timer=setTimeout(async()=>{try{console.log('Last QA checkpoint',await fs.readFile(reportPath,'utf8'));}catch{console.log('No main-entry checkpoint written');}if(child.pid)spawn(path.join(env.SystemRoot??env.WINDIR,'System32','taskkill.exe'),['/PID',String(child.pid),'/T','/F'],{env,stdio:'ignore'});reject(new Error('QA timeout'));},90000);
    child.once('error',e=>{clearTimeout(timer);reject(e)});child.once('exit',code=>{clearTimeout(timer);resolve(code)});
   });
   const report=JSON.parse(await fs.readFile(reportPath,'utf8'));console.log(JSON.stringify(report,null,2));assert.equal(code,0);assert.equal(report.ok,true);assert.equal(report.checks.length,6);
 }
}finally{await fs.rm(stage,{recursive:true,force:true,maxRetries:5,retryDelay:200});}
