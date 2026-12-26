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
/** Isolated fixture diagnostics only; never included in the product runner. */
interface NativeReceipt {ok:boolean;elapsedMs:number}
interface RunnerOutcome {raw:string|undefined;failed:boolean;disposed:boolean;boundaryClosed:boolean;stagedPath:string;nativeDisposal:NativeReceipt|null}
let outcome:RunnerOutcome|null=null,stagedPath:string|null=null,nativeDisposal:NativeReceipt|null=null;
export function resetQaRunnerOutcome():void{assertQaInvocation();outcome=null;stagedPath=null;nativeDisposal=null;}
export function takeQaRunnerOutcome():RunnerOutcome|null{assertQaInvocation();const value=outcome;outcome=null;stagedPath=null;nativeDisposal=null;return value;}
export function recordQaStagedPath(file:string):void{
 assertQaInvocation();assert(stagedPath===null);
 const dir=path.join(app.getPath('userData'),'assistant-temp');assert(equal(path.dirname(file),dir));
 assert(/^inference-[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}\.gguf$/.test(path.basename(file)));
 const f=fs.lstatSync(file);assert(f.isFile()&&!f.isSymbolicLink()&&f.nlink===1&&f.size===0&&equal(fs.realpathSync(file),file));
 stagedPath=file;
}
export function assertQaStageForDisposal(root:string,file:string):void{
 assertQaInvocation();assert(stagedPath&&equal(stagedPath,file)&&equal(root,path.join(app.getPath('userData'),'assistant-temp')));assert(nativeDisposal===null);
}
export function recordQaNativeDisposal(ok:boolean,elapsedMs:number):void{
 assertQaInvocation();assert(stagedPath&&nativeDisposal===null&&typeof ok==='boolean'&&Number.isSafeInteger(elapsedMs)&&elapsedMs>=0);
 nativeDisposal={ok,elapsedMs};console.log('QA_NATIVE_DISPOSAL_SETTLED',JSON.stringify(nativeDisposal));markQaRunnerStage(ok?'native-remove-ok':'native-remove-denied');
}
export function recordQaRunnerOutcome(raw:string|undefined,failed:boolean,disposed:boolean,boundaryClosed:boolean):void{
 assertQaInvocation();assert(raw===undefined||typeof raw==='string'&&raw.length<=8000);
 assert(stagedPath);outcome={raw,failed,disposed,boundaryClosed,stagedPath,nativeDisposal};
}
export function markQaRunnerStage(phase:string):void{
 assertQaInvocation();assert(/^[a-z0-9-]{1,60}$/.test(phase));
 const target=path.join(process.env.QWEN_NATIVE_QA_STAGE!,'runner-progress.json');
 fs.writeFileSync(target,JSON.stringify({phase}));console.log('QA_RUNNER_STAGE',phase);
}
