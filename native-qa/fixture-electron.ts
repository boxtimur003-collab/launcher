/** Test-process-only native consent seam. Never shipped/imported in product.
 * BrowserWindow/Menu are real Electron; ONLY the modal human response is a
 * clearly labelled, explicit, main-owned fixture gesture (not physical click).
 * No OS input injection or renderer-originated consent authority. */
import assert from 'node:assert/strict';
import {BrowserWindow,Menu} from 'electron';
export {BrowserWindow,Menu};
let armed:{id:number;response:0|1;kind:'initial'|'resume'}|null=null;
const records:Array<{id:number;kind:string;response:number;visible:boolean;focused:boolean}>=[];
export function nativeReady(window:BrowserWindow):boolean{return !window.isDestroyed()&&window.isVisible()&&window.isFocused()&&!window.isMinimized();}
export function armFixtureGesture(window:BrowserWindow,response:0|1,kind:'initial'|'resume'){
 assert.equal(armed,null,'fixture gesture is one-shot');assert.ok(nativeReady(window),'fixture gesture requires real focused visible test window');armed={id:window.id,response,kind};
}
export function promptRecords(){return [...records];}
export const dialog={
 async showMessageBox(window:BrowserWindow,options:{title?:string;message?:string;detail?:string;buttons?:string[];defaultId?:number;cancelId?:number;noLink?:boolean}){
  const gesture=armed;armed=null;assert.ok(gesture,'no unarmed fixture consent');assert.equal(gesture.id,window.id);assert.ok(nativeReady(window),'native window must remain visible and focused');assert.equal(options.defaultId,0);assert.equal(options.cancelId,0);
  if(gesture.kind==='initial'){assert.equal(options.title,'Помощь владельца');assert.deepEqual(options.buttons,['Отмена','Разрешить']);assert.match(options.detail??'',/Рабочий стол, другие окна, файлы, системный ввод и пароли недоступны/);}
  else{assert.equal(options.title,'Продолжить помощь?');assert.deepEqual(options.buttons,['Остаться на паузе','Продолжить']);}
  records.push({id:window.id,kind:gesture.kind,response:gesture.response,visible:window.isVisible(),focused:window.isFocused()});
  // Deliberately labelled fixture response; NOT a real OS dialog/button press.
  return {response:gesture.response,checkboxChecked:false};
 }
};
