/** Standalone or packaged Electron diagnostic, identical synthetic deletion
 * path and traced native helper, no model, profile data, network or updater. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {createAssistantTemp,verifyAssistantTemp} from '../src/main/assistantTemp';
import {nativeAssistantCleanupFixture} from '../src/main/assistantCleanupOps';
import {encodeCaptured,invokeDedicated} from './dedicated-native-fixture';
import {LOCAL_MODEL_RUNTIME_RELEASE_READY,LOCAL_ASSISTANT_NATIVE_CLEANUP_READY,LOCAL_RAM_MUTATION_RELEASE_READY,LOCAL_ASSISTANT_MANAGED_DOWNLOAD_READY} from '../src/shared/assistantModelCatalog';
const stage=process.env.ASSISTANT_DIAG_STAGE,runnerTemp=process.env.ASSISTANT_DIAG_RUNNER_TEMP,mode=process.env.ASSISTANT_DIAG_MODE,report=process.env.ASSISTANT_DIAG_REPORT;
assert(stage&&runnerTemp&&report&&process.platform==='win32'&&process.arch==='x64'&&(mode==='node-sanitized'||mode==='electron-sanitized'));
const same=(a:string,b:string)=>a.toLowerCase()===b.toLowerCase();const st=fs.lstatSync(stage);assert(st.isDirectory()&&!st.isSymbolicLink()&&same(fs.realpathSync(stage),stage));
const rel=path.relative(runnerTemp,stage);assert(rel&&!path.isAbsolute(rel)&&rel!=='..'&&!rel.startsWith('..'+path.sep));
assert(same(fs.realpathSync(runnerTemp),runnerTemp));assert(same(report,path.join(stage,'result.json')));
assert(same(process.cwd(),path.join(path.dirname(stage),'runtime')));
const userData=path.join(stage,'private','userData'),sessionData=path.join(stage,'private','session'),home=path.join(stage,'private','home');
for(const p of [userData,sessionData,home,path.join(home,'AppData','Roaming'),path.join(home,'AppData','Local'),path.join(stage,'private','temp')]){fs.mkdirSync(p,{recursive:true});assert(same(fs.realpathSync(p),p));}
for(const key of ['TEMP','TMP'])assert(same(process.env[key]??'',path.join(stage,'private','temp')));
assert(same(process.env.USERPROFILE??'',home)&&same(process.env.APPDATA??'',path.join(home,'AppData','Roaming'))&&same(process.env.LOCALAPPDATA??'',path.join(home,'AppData','Local')));
for(const flag of [LOCAL_MODEL_RUNTIME_RELEASE_READY,LOCAL_ASSISTANT_NATIVE_CLEANUP_READY,LOCAL_RAM_MUTATION_RELEASE_READY,LOCAL_ASSISTANT_MANAGED_DOWNLOAD_READY])assert.equal(flag,false);
let electronApp:typeof import('electron').app|undefined;
if(mode==='electron-sanitized'){
 const {app}=require('electron') as typeof import('electron');assert(app.isPackaged&&process.versions.electron==='44.12.2');assert.equal(path.basename(process.execPath).toLowerCase(),'timorassistantdiag.exe');
 app.setPath('appData',path.join(home,'AppData','Roaming'));app.setPath('userData',userData);app.setPath('sessionData',sessionData);
 for(const sw of ['disable-background-networking','disable-component-update','no-first-run','disable-sync'])app.commandLine.appendSwitch(sw);
 app.enableSandbox();electronApp=app;
}else assert.equal(process.versions.electron,undefined);
let wrote=false;
const finish=(data:Record<string,unknown>,status:number)=>{if(wrote)return;wrote=true;fs.writeFileSync(report,JSON.stringify({mode,node:process.versions.node,electron:process.versions.electron??null,...data}),{flag:'wx'});console.log('QA_CONTEXT_RESULT',JSON.stringify({mode,...data}));if(electronApp)electronApp.exit(status);else process.exitCode=status;};
const safe=(e:unknown)=>e instanceof Error?e.message.replaceAll(stage,'[synthetic-stage]').slice(0,200):'unknown';
async function run(){
 if(electronApp)await electronApp.whenReady();
 const bytes=Buffer.from('GGUF synthetic Windows cleanup context diagnostic');
 const digest=createHash('sha256').update(bytes).digest('hex');
 const sentinelDir=path.join(userData,'assistant-temp');fs.mkdirSync(sentinelDir);const sentinel=path.join(sentinelDir,'inference-12345678-1234-1234-1234-123456789abc.gguf');fs.writeFileSync(sentinel,'SENTINEL',{flag:'wx'});
 let nativeCalls=0;const ops={...nativeAssistantCleanupFixture,async removeCaptured(root:string,rootId:import('node:fs').BigIntStats,file:string,stamp:import('node:fs').BigIntStats){
  nativeCalls++;assert.equal(nativeCalls,1);assert(same(root,sentinelDir)&&same(path.dirname(file),root)&&file!==sentinel);
  const payload=encodeCaptured(root,rootId,file,stamp);assert(payload);return await invokeDedicated(process.cwd(),payload)==='removed';
 }};
 const t=await createAssistantTemp(userData,bytes.length,ops);await t.handle.writeFile(bytes);await t.handle.sync();await verifyAssistantTemp(t,bytes.length,digest,new AbortController().signal);
 const start=Date.now();const disposed=await t.dispose(),elapsedMs=Date.now()-start;
 let absent=false;try{fs.lstatSync(t.path);}catch(e){if((e as NodeJS.ErrnoException).code==='ENOENT')absent=true;else throw e;}
 assert.equal(nativeCalls,1);assert.equal(fs.readFileSync(sentinel,'utf8'),'SENTINEL');assert(disposed&&absent);
 // Exact valid sentinel identity plus one trailing byte must be refused by
 // the new front door BEFORE calling unchanged native deletion.
 const rootId=fs.lstatSync(sentinelDir,{bigint:true}),sentinelId=fs.lstatSync(sentinel,{bigint:true}),valid=encodeCaptured(sentinelDir,rootId,sentinel,sentinelId);assert(valid);
 const malformed=await invokeDedicated(process.cwd(),Buffer.concat([valid,Buffer.from([1])]));
 assert.equal(malformed,'refused');assert.equal(fs.readFileSync(sentinel,'utf8'),'SENTINEL');
 // Both false and true are valid diagnostic outcomes. Never claim product
 // readiness from a diagnostic or retry a refused operation.
 finish({diagnosticCompleted:true,disposed,stagedAbsent:absent,nativeCalls,elapsedMs,sentinelIntact:true,gatesFalse:true,malformedRefused:true},0);
}
void run().catch(e=>{finish({diagnosticCompleted:false,error:safe(e)},1);});
