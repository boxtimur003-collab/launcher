import assert from 'node:assert/strict';
import type {BrowserWindow} from 'electron';
import {assertQaInvocation} from './qaGuard';
let arm:BrowserWindow|null=null,calls=0;
export function isBusy(id:string):boolean{assertQaInvocation();return id!=='fixture-instance';}
export function armQaModelPicker(win:BrowserWindow):void{assertQaInvocation();assert(process.env.QWEN_HOST_QA_MODE==='active'&&arm===null&&calls===0);arm=win;}
export function pickerCalls():number{return calls;}
export async function qaPickModel(win:BrowserWindow):Promise<{canceled:boolean;filePaths:string[]}>{
 assertQaInvocation();assert(process.env.QWEN_HOST_QA_MODE==='active'&&arm===win&&calls===0,'synthetic picker not armed by actual UI click');
 arm=null;calls++;return {canceled:false,filePaths:[process.env.QWEN_NATIVE_QA_MODEL!]};
}
export function assertQaManualRuntime():void{assertQaInvocation();assert.equal(process.env.QWEN_HOST_QA_MODE,'active');}
