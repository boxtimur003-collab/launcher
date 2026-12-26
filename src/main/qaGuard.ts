import {app} from 'electron';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
const equal=(a:string,b:string)=>path.normalize(a).toLowerCase()===path.normalize(b).toLowerCase();
export function assertQaInvocation():void{
 assert(process.platform==='win32'&&process.arch==='x64'&&app.isPackaged&&process.versions.electron==='44.12.2');
 assert.equal(path.basename(process.execPath).toLowerCase(),'timorqwennativeqa.exe');
 const stage=process.env.QWEN_NATIVE_QA_STAGE;
 assert(process.env.QWEN_NATIVE_QA==='1'&&stage&&path.isAbsolute(stage)&&path.basename(stage).startsWith('qwen-native-fixture-'));
 const st=fs.lstatSync(stage);assert(st.isDirectory()&&!st.isSymbolicLink()&&equal(fs.realpathSync(stage),stage));
 const approvedTemp=process.env.QWEN_NATIVE_QA_RUNNER_TEMP;assert(approvedTemp&&equal(fs.realpathSync(approvedTemp),approvedTemp));
 const relative=path.relative(approvedTemp,stage);assert(relative&&!path.isAbsolute(relative)&&relative!=='..'&&!relative.startsWith('..'+path.sep));
 assert(equal(app.getPath('userData'),path.join(stage,'private','userData')));
 assert(equal(app.getPath('sessionData'),path.join(stage,'private','session')));
 assert(equal(process.cwd(),path.join(stage,'runtime')));
}
interface ReadOnlyReceipt {opened:boolean;closed:boolean;closeMs:number|null;volume:'system'|'synthetic-runner-temp'|null;full:boolean}
interface RunnerOutcome {raw:string|undefined;failed:boolean;closed:boolean;boundaryClosed:boolean;receipt:ReadOnlyReceipt}
let outcome:RunnerOutcome|null=null;
let receipt:ReadOnlyReceipt={opened:false,closed:false,closeMs:null,volume:null,full:false};
export function resetQaRunnerOutcome():void{assertQaInvocation();outcome=null;receipt={opened:false,closed:false,closeMs:null,volume:null,full:false};}
export function takeQaRunnerOutcome():RunnerOutcome|null{assertQaInvocation();const value=outcome;outcome=null;return value;}
function assertQaModelPath(file:string):void{
 assertQaInvocation();
 const stage=process.env.QWEN_NATIVE_QA_STAGE!,official=process.env.QWEN_NATIVE_QA_MODEL!;
 assert(equal(file,official)||equal(file,path.join(stage,'private','bad-q3.gguf')));
 const relative=path.relative(process.env.QWEN_NATIVE_QA_RUNNER_TEMP!,file);assert(relative&&!path.isAbsolute(relative)&&relative!=='..'&&!relative.startsWith('..'+path.sep));
}
/** Only the exact production anchor is used when hosted temp is on SystemRoot.
 * Otherwise synthetic RUNNER_TEMP is explicit, never a production path policy. */
export function qaVolumeAnchor(file:string):string{
 assertQaModelPath(file);const system=process.env.SystemRoot;
 if(system&&equal(path.parse(system).root,path.parse(file).root)){receipt.volume='system';return system;}
 const anchor=process.env.QWEN_NATIVE_QA_RUNNER_TEMP!;assert(equal(fs.realpathSync(anchor),anchor)&&equal(path.parse(anchor).root,path.parse(file).root));receipt.volume='synthetic-runner-temp';return anchor;
}
export function recordQaDescriptorOpened(file:string):void{assertQaModelPath(file);assert(!receipt.opened&&!receipt.closed);receipt.opened=true;markQaRunnerStage('readonly-descriptor-opened');}
export function recordQaDescriptorClosed(elapsedMs:number):void{assertQaInvocation();assert(receipt.opened&&!receipt.closed&&Number.isSafeInteger(elapsedMs)&&elapsedMs>=0);receipt.closed=true;receipt.closeMs=elapsedMs;console.log('QA_READONLY_DESCRIPTOR_CLOSED',JSON.stringify({elapsedMs,volume:receipt.volume}));markQaRunnerStage('readonly-descriptor-closed');}
export function recordQaFullyServed():void{assertQaInvocation();assert(receipt.opened&&!receipt.closed&&!receipt.full);receipt.full=true;markQaRunnerStage('readonly-full-authenticated-eof');}
export function recordQaRunnerOutcome(raw:string|undefined,failed:boolean,closed:boolean,boundaryClosed:boolean):void{
 assertQaInvocation();assert(raw===undefined||typeof raw==='string'&&raw.length<=8000);
 outcome={raw,failed,closed,boundaryClosed,receipt:{...receipt}};
}
export function markQaRunnerStage(phase:string):void{
 assertQaInvocation();assert(/^[a-z0-9-]{1,60}$/.test(phase));
 fs.writeFileSync(path.join(process.env.QWEN_NATIVE_QA_STAGE!,'runner-progress.json'),JSON.stringify({phase}));console.log('QA_RUNNER_STAGE',phase);
}
