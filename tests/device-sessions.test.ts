import { test } from 'node:test';
import assert from 'node:assert/strict';
import { coarseDevice, cleanSession, inspectPermissions, permissionLabel, activityLabel, activityOnline, canPromptSession, startDeviceSession, type DeviceRow } from '../web/assets/device-sessions.mjs';

test('device metadata is coarse and excludes identificatory details',()=>{
  assert.deepEqual(coarseDevice('Mozilla/5.0 (Linux; Android 15; Pixel 8) Chrome/133.0.0.0'),{platform:'Android',browser:'Chrome',surface:'web'});
  assert.deepEqual(coarseDevice('iPhone; Safari/18 FxiOS/1'),{platform:'iPhone',browser:'Firefox',surface:'web'});
  assert.deepEqual(coarseDevice('Windows NT 10.0; Chrome/133 Edg/133'),{platform:'Windows',browser:'Edge',surface:'web'});
  assert.deepEqual(coarseDevice('Macintosh; Electron/35 Chrome/133','app'),{platform:'Mac',browser:'—',surface:'app'});
});
test('permissions unknown and unavailable are never falsely shown as denied or granted',async()=>{
  assert.equal(permissionLabel('unexpected'),'Неизвестно');
  assert.equal(permissionLabel('notGranted'),'Не выдано');
  assert.equal(permissionLabel('granted'),'Разрешено');
  assert.deepEqual(await inspectPermissions({permissions:{query:async (o:{name:string})=>{if(o.name==='camera')throw Error('unsupported');return {state:'granted'}}}} as unknown as Navigator),{mic:'granted',cam:'unknown'});
});
test('foreground freshness and targeted prompt eligibility expire independently',()=>{
  const now=1000000,row:DeviceRow={name:'Synthetic',platform:'Android',browser:'—',surface:'app',foreground:true,mic:'unknown',cam:'prompt',at:now};
  assert.equal(activityLabel(now-35000,now,true),'Был(а) в сети 30 сек назад');
  assert.equal(activityLabel(now-45000,now,true),'Был(а) в сети 40 сек назад');
  assert.equal(activityLabel(now-125000,now,true),'Был(а) в сети 2 мин назад');
  assert.equal(activityLabel(null,now,true),'Подключён · активность неизвестна');
  assert.equal(activityOnline(now-33000,now),false);
  assert.equal(canPromptSession(row,now+120001),false);
  assert.equal(canPromptSession({...row,foreground:false},now),false);
  assert.equal(cleanSession({...row,at:now-300001},now),null);
  assert.deepEqual(cleanSession({...row,ua:'private model'},now),row);
});
test('session writes and voluntary targeted prompts do not start media or keep hidden tabs active',async()=>{
  const originalDocument=Object.getOwnPropertyDescriptor(globalThis,'document'),originalWindow=Object.getOwnPropertyDescriptor(globalThis,'window');
  let focused=true;const doc=Object.assign(new EventTarget(),{visibilityState:'visible',hasFocus:()=>focused}),win=new EventTarget();
  Object.defineProperty(globalThis,'document',{configurable:true,value:doc});Object.defineProperty(globalThis,'window',{configurable:true,value:win});
  const writes:unknown[]=[],shown:(string|null)[]=[],removed:string[]=[],watched:string[]=[];let touches=0,reads=0,now=1000000;
  let connection:(yes:boolean)=>void=()=>{},prompt:(value:unknown)=>void=()=>{};
  const controller=startDeviceSession({name:'Synthetic',device:coarseDevice('Android Chrome/1','app'),now:()=>now,onPrompt:v=>shown.push(v),readPermissions:async()=>{reads++;return {mic:'unknown',cam:'prompt'}},transport:{
    timestamp:()=>now,write:async(sid,row)=>{writes.push({sid,row})},touchActivity:async()=>{touches++},watchPrompt:(sid,cb)=>{watched.push(sid);prompt=cb;return ()=>{}},watchConnection:cb=>{connection=cb;return ()=>{}},registerDisconnect:()=>Promise.resolve(),dismiss:async sid=>{removed.push(sid)},remove:async sid=>{removed.push(sid)}
  }});
  const tick=()=>new Promise(resolve=>setImmediate(resolve));
  try{
    connection(true);await tick();assert.equal(writes.length,1);assert.equal(touches,1);assert.equal(reads,1);assert.deepEqual(watched,[controller.sid]);
    prompt({at:now});assert.equal(shown.at(-1),controller.sid);
    doc.visibilityState='hidden';doc.dispatchEvent(new Event('visibilitychange'));await tick();assert.equal(shown.at(-1),null);assert.equal(writes.length,2);assert.equal(touches,2);assert.equal(reads,1);
    controller.refresh();await tick();assert.equal(writes.length,2);
    now+=121000;doc.visibilityState='visible';doc.dispatchEvent(new Event('visibilitychange'));await tick();assert.equal(shown.at(-1),null);assert.equal(writes.length,3);assert.equal(touches,3);
    prompt({at:now});assert.equal(shown.at(-1),controller.sid);
    focused=false;win.dispatchEvent(new Event('blur'));await tick();assert.equal(shown.at(-1),null);assert.equal(touches,4);assert.equal(reads,2);
    focused=true;win.dispatchEvent(new Event('focus'));await tick();assert.equal(shown.at(-1),controller.sid);assert.equal(touches,5);
    await controller.dismiss();assert.equal(shown.at(-1),null);
  }finally{
    controller.stop();if(originalDocument)Object.defineProperty(globalThis,'document',originalDocument);else Reflect.deleteProperty(globalThis,'document');if(originalWindow)Object.defineProperty(globalThis,'window',originalWindow);else Reflect.deleteProperty(globalThis,'window');
  }
  assert.deepEqual(removed,[controller.sid,controller.sid]);
});
