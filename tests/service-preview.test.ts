import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SERVICE_PREVIEW_KEY,SERVICE_PREVIEW_ICONS,servicePreviewEnabled,setServicePreviewEnabled,subscribeServicePreview,bindServicePreviewWheel,unavailableServiceLabel } from '../web/assets/service-preview.mjs';

test('visual service carousel is default off; local preference stores only one explicit on/off bit',()=>{
  const values=new Map<string,string>();
  const original=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
  try{
    Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:(key:string)=>values.get(key)??null,setItem:(key:string,val:string)=>values.set(key,val)}});
    assert.equal(servicePreviewEnabled(),false);
    setServicePreviewEnabled(true);
    assert.deepEqual([...values],[[SERVICE_PREVIEW_KEY,'on']]);
    assert.equal(servicePreviewEnabled(),true);
    setServicePreviewEnabled(false);
    assert.deepEqual([...values],[[SERVICE_PREVIEW_KEY,'off']]);
    assert.equal(servicePreviewEnabled(),false);
    values.set(SERVICE_PREVIEW_KEY,'unexpected');assert.equal(servicePreviewEnabled(),false);
  }finally{if(original)Object.defineProperty(globalThis,'localStorage',original);else Reflect.deleteProperty(globalThis,'localStorage');}
});
test('local fallback only notifies subscribers, disabled services contain no address or session',()=>{
 const original=Object.getOwnPropertyDescriptor(globalThis,'localStorage'),nativeWindow=Object.getOwnPropertyDescriptor(globalThis,'window');let updates=0;
 try{
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:()=>{throw Error('disabled')},setItem:()=>{throw Error('disabled')}}});
  Object.defineProperty(globalThis,'window',{configurable:true,value:new EventTarget()});
  const off=subscribeServicePreview(()=>updates++);
  setServicePreviewEnabled(true);assert.equal(servicePreviewEnabled(),true);
  setServicePreviewEnabled(false);assert.equal(servicePreviewEnabled(),false);assert.equal(updates,2);
  off();setServicePreviewEnabled(false);assert.equal(updates,2);
 }finally{
  if(original)Object.defineProperty(globalThis,'localStorage',original);else Reflect.deleteProperty(globalThis,'localStorage');
  if(nativeWindow)Object.defineProperty(globalThis,'window',nativeWindow);else Reflect.deleteProperty(globalThis,'window');
 }
 assert.deepEqual(SERVICE_PREVIEW_ICONS.map(s=>s.id),['vk','max','telegram','telemost']);
 for(const service of SERVICE_PREVIEW_ICONS){
   assert.ok(service.mark||service.path);
   assert.ok(unavailableServiceLabel(service.name).includes('пока недоступен'));
   assert.ok(Object.keys(service).every(k=>['id','name','mark','path'].includes(k)));
 }
});
test('wheel only consumes actual overflow movement, preserves scrolling/zoom at edges, unbinds cleanly',()=>{
 type WheelMock={ctrlKey:boolean;deltaX:number;deltaY:number;deltaMode:number;preventDefault():void};
 let listener:((e:WheelMock)=>void)|undefined;
 const node={scrollLeft:0,scrollWidth:200,clientWidth:100,addEventListener:(_type:string,fn:(e:WheelMock)=>void)=>{listener=fn;},removeEventListener:()=>{listener=undefined;}};
 const off=bindServicePreviewWheel(node as unknown as Parameters<typeof bindServicePreviewWheel>[0]);
 let prevented=0;
 const send=(dy:number,ctrlKey=false)=>listener?.({ctrlKey,deltaX:0,deltaY:dy,deltaMode:0,preventDefault:()=>{prevented++;}});
 send(-10);assert.equal(prevented,0);
 send(20);assert.equal(node.scrollLeft,20);assert.equal(prevented,1);
 send(20,true);assert.equal(node.scrollLeft,20);assert.equal(prevented,1);
 node.scrollLeft=100;send(10);assert.equal(prevented,1);
 node.clientWidth=200;send(-10);assert.equal(prevented,1);
 off();assert.equal(listener,undefined);
});
test('EXE/APK/web use same inactive placeholders, no external action and native chat remains current',()=>{
 const read=(file:string)=>readFileSync(file,'utf8');
 const component=read('src/renderer/components/ServicePreview.tsx');
 assert.match(component,/aria-current="true"/);assert.match(component,/aria-disabled="true"/);
 const render=component.split('export function ServicePreview({')[1];
 assert.doesNotMatch(render,/onClick|href=|openExternal|fetch\(|iframe|token|password/);
 assert.match(read('src/renderer/pages/Friends.tsx'),/<ServicePreview nativeIcon=\{<BrandPickaxe/);
 assert.match(read('src/mobile/App.tsx'),/!contacts && <ServicePreview nativeIcon=\{<Pickaxe/);
 const web=read('web/assets/chat-tc2.js').split('function TcServicePreview()')[1].split('function TcServicePreviewSetting()')[0];
 assert.match(web,/'aria-current':'true'/);assert.match(web,/'aria-disabled':'true'/);
 assert.doesNotMatch(web,/onClick|href:|fetch\(|iframe|token|password|openExternal/);
 assert.doesNotMatch(read('android-native/TimorPlugin.java'),/openVkBrowser/);
 assert.match(read('web/index.html'),/service-preview\.css\?v=1/);
});
