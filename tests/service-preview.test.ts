import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SERVICE_PREVIEW_ICONS,servicePreviewEnabled,bindServicePreviewWheel,unavailableServiceLabel } from '../web/assets/service-preview.mjs';

import {VISUAL_FEATURE_ROLLOUT_READY,createVisualFeatureStore,watchVisualFeatureLeavesFixture,watchVisualFeatureLeaves,acceptVisualFeature,acceptVisualFeatures,visualFeatures,writeVisualFeature,visualFeatureGoogleOwner,type VisualFeatureKey} from '../web/assets/global-visual-features.mjs';
test('visual service carousel is default on and legacy device preferences do not change it',()=>{
  const original=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
  try{
    Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:()=> 'off',setItem:()=>{throw Error('must not write');}}});
    assert.equal(servicePreviewEnabled(),true);
    assert.equal(createVisualFeatureStore(false).visualFeatures().servicePreview,true);
  }finally{if(original)Object.defineProperty(globalThis,'localStorage',original);else Reflect.deleteProperty(globalThis,'localStorage');}
});
test('shared snapshot listeners see actual updates; repeat snapshot and unsubscribe do not notify',()=>{
 const store=createVisualFeatureStore(true);let updates=0;
 const {acceptVisualFeatures,visualFeatures,subscribeVisualFeatures}=store;
 acceptVisualFeatures(null);const off=subscribeVisualFeatures(()=>updates++);
 acceptVisualFeatures({servicePreview:false});assert.equal(visualFeatures().servicePreview,false);
 acceptVisualFeatures({servicePreview:false});assert.equal(updates,1);
 acceptVisualFeatures({servicePreview:true});assert.equal(updates,2);
 off();acceptVisualFeatures(null);assert.equal(updates,2);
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
 const web=read('web/assets/chat-tc2.js').split('function TcServicePreview()')[1].split('function TcGlobalVisualSettings()')[0];
 assert.match(web,/'aria-current':'true'/);assert.match(web,/'aria-disabled':'true'/);
 assert.doesNotMatch(web,/onClick|href:|fetch\(|iframe|token|password|openExternal/);
 assert.doesNotMatch(read('android-native/TimorPlugin.java'),/openVkBrowser/);
 assert.match(read('web/index.html'),/service-preview\.css\?v=1/);
});

test('owner-only global UI writes require loaded connected state and exact bool keys in isolated enabled verification store',async()=>{
  const {acceptVisualFeatures,setVisualFeaturesConnected,writeVisualFeature,visualFeatures,subscribeVisualFeatures,visualFeaturesReadError}=createVisualFeatureStore(true);
  const owner={uid:'owner-fixture',email:'boxtimur003@gmail.com',emailVerified:true};
  const member={uid:'other-fixture',email:'other@example.invalid',emailVerified:true};
  let calls=0;const setter=async(path:string,value:boolean)=>{calls++;assert.equal(path,'visualFeatures/holidayGarland');assert.equal(value,false);};
  acceptVisualFeatures(null);setVisualFeaturesConnected(false);
  await assert.rejects(writeVisualFeature(()=>owner,'holidayGarland',false,setter));
  setVisualFeaturesConnected(true);
  assert.equal(visualFeatures().loaded,false);
  await assert.rejects(writeVisualFeature(()=>owner,'holidayGarland',false,setter));
  acceptVisualFeatures(null);
  await assert.rejects(writeVisualFeature(()=>member,'holidayGarland',false,setter));
  await assert.rejects(writeVisualFeature(()=>({...owner,emailVerified:false}),'holidayGarland',false,setter));
  await assert.rejects(writeVisualFeature(()=>owner,'notAKey' as VisualFeatureKey,false,setter));
  await assert.rejects(writeVisualFeature(()=>owner,'holidayGarland','false' as unknown as boolean,setter));
  await writeVisualFeature(()=>owner,'holidayGarland',false,setter);assert.equal(calls,1);
  assert.equal(visualFeatures().holidayGarland,true); // write is not a local toggle
  let snapshots=0;const stop=subscribeVisualFeatures(()=>snapshots++);
  acceptVisualFeatures({holidayGarland:false,servicePreview:true});assert.equal(visualFeatures().holidayGarland,false);assert.equal(snapshots,1);
  visualFeaturesReadError();assert.equal(visualFeatures().holidayGarland,false);assert.equal(visualFeatures().loaded,false);
  await assert.rejects(writeVisualFeature(()=>owner,'holidayGarland',false,setter));stop();setVisualFeaturesConnected(false);acceptVisualFeatures(null);
});
test('ordinary settings are free of global controls and admin surfaces use guarded writers',()=>{
 const read=(file:string)=>readFileSync(file,'utf8');
 assert.doesNotMatch(read('src/mobile/AppearancePanel.tsx'),/Новогодняя гирлянда|setHolidayGarlandEnabled/);
 assert.doesNotMatch(read('src/renderer/pages/Settings.tsx'),/Новогодняя гирлянда|ServicePreviewSetting/);
 assert.match(read('src/renderer/pages/Settings.tsx'),/activeGroup==='admin'&&T\.isAdmin/);
 assert.match(read('src/mobile/SettingsTab.tsx'),/page === 'admin' && owner[^\n]*<GlobalVisualSettings/);
 const web=read('web/assets/chat-tc2.js');assert.doesNotMatch(web,/setHolidayGarlandEnabled|setServicePreviewEnabled|TcServicePreviewSetting/);
 assert.match(web,/if\(!tcIsAdmin\(\)\|\|!visualFeatureOwner\(Yr.currentUser\)\)return null/);
});

test('public visual flag leaf snapshots require both permitted reads before owner writes in isolated enabled verification store',()=>{
 const {visualFeaturesReadError,setVisualFeaturesConnected,acceptVisualFeature,visualFeatures,visualFeatureReadError,acceptVisualFeatures}=createVisualFeatureStore(true);
 visualFeaturesReadError();setVisualFeaturesConnected(true);acceptVisualFeature('holidayGarland',null);assert.equal(visualFeatures().loaded,false);
 acceptVisualFeature('servicePreview',false);assert.equal(visualFeatures().loaded,true);assert.equal(visualFeatures().servicePreview,false);
 visualFeatureReadError('servicePreview');assert.equal(visualFeatures().loaded,false);
 acceptVisualFeature('servicePreview','false');assert.equal(visualFeatures().loaded,false);
 acceptVisualFeature('servicePreview',null);assert.equal(visualFeatures().loaded,true);
 visualFeaturesReadError();setVisualFeaturesConnected(false);acceptVisualFeatures(null);
});

test('disabled fixture ignores remote input; staged singleton requires strict current Google claims and exact leaf readiness',async()=>{
 assert.equal(VISUAL_FEATURE_ROLLOUT_READY,true);
 acceptVisualFeature('holidayGarland',false);acceptVisualFeatures({holidayGarland:false});
 assert.equal(visualFeatures().holidayGarland,true); // no disconnected or fixture-only batch injection
 const owner={uid:'owner-fixture',email:'boxtimur003@gmail.com',emailVerified:true};
 const stale=createVisualFeatureStore(false,true);let called=0,updates=0;const off=stale.subscribeVisualFeatures(()=>updates++);
 stale.acceptVisualFeatures({holidayGarland:false,servicePreview:false});stale.acceptVisualFeature('holidayGarland',false);stale.setVisualFeaturesConnected(true);
 await assert.rejects(stale.writeVisualFeature(()=>owner,'holidayGarland',false,async()=>{called++;}));
 assert.deepEqual(stale.visualFeatures(),{holidayGarland:true,servicePreview:true,loaded:false,connected:false});assert.equal(updates,0);off();
 const observations=new Map<string,(value:unknown)=>void>();
 const dispose=watchVisualFeatureLeaves((path,accept)=>{observations.set(path,accept);return()=>observations.delete(path);});
 const identity={...owner,getIdTokenResult:async()=>({signInProvider:'google.com',claims:{sub:owner.uid,email:owner.email,email_verified:true,firebase:{sign_in_provider:'google.com'}}})};
 const setValue=async(path:string,value:boolean)=>{called++;assert.equal(path,'visualFeatures/holidayGarland');assert.equal(value,false);};
 try{
  assert.deepEqual([...observations.keys()],['.info/connected']);observations.get('.info/connected')!(true);
  assert.deepEqual([...observations.keys()],['.info/connected','visualFeatures/holidayGarland','visualFeatures/servicePreview']);
  observations.get('visualFeatures/holidayGarland')!(true);
  await assert.rejects(writeVisualFeature(()=>identity,'holidayGarland',false,setValue));
  observations.get('visualFeatures/servicePreview')!(true);
  await assert.rejects(writeVisualFeature(()=>owner,'holidayGarland',false,setValue));
  await writeVisualFeature(()=>identity,'holidayGarland',false,setValue);assert.equal(called,1);
  assert.equal(visualFeatures().holidayGarland,true); // no local mutation is the server acknowledgement
 }finally{dispose();}
 assert.equal(visualFeatures().loaded,false);assert.equal(visualFeatures().connected,false);
 const web=readFileSync('web/assets/chat-tc2.js','utf8'),native=readFileSync('src/renderer/social/visualFeatures.ts','utf8'),controls=readFileSync('src/renderer/components/GlobalVisualControls.tsx','utf8');
 assert.match(web,/if\(!?VISUAL_FEATURE_ROLLOUT_READY\)\{\s*watchVisualFeatureLeaves\(/);
 assert.match(native,/if\(!VISUAL_FEATURE_ROLLOUT_READY\)return/);
 for(const source of [web,controls]){assert.match(source,/const disabled=!VISUAL_FEATURE_ROLLOUT_READY/);assert.match(source,/Управление недоступно до проверки правил сервера/);assert.match(source,/Сервер подтвердил изменение\. Синхронизация других устройств не проверяется\./);}
});

test('strict Google client eligibility denies other providers, generic/worker claims, and mismatched account token',async()=>{
 const owner={uid:'owner-fixture',email:'boxtimur003@gmail.com',emailVerified:true};
 const claims={sub:owner.uid,email:owner.email,email_verified:true,firebase:{sign_in_provider:'google.com'}};
 const result=(over:Record<string,unknown>={},provider='google.com')=>({signInProvider:provider,claims:{...claims,...over}});
 const fake=(r:ReturnType<typeof result>)=>({...owner,getIdTokenResult:async()=>r});
 assert.equal(await visualFeatureGoogleOwner(fake(result())),true);
 for(const r of [result({sub:'someone-else'}),result({email:'other@example.invalid'}),result({email_verified:false}),result({firebase:{sign_in_provider:'password'}}),result({timorWorker:true}),result({},'password')])assert.equal(await visualFeatureGoogleOwner(fake(r)),false);
 assert.equal(await visualFeatureGoogleOwner({...fake(result()),uid:'timor-worker-v1'}),false);
 assert.equal(await visualFeatureGoogleOwner({...owner,getIdTokenResult:async()=>{throw Error('token unavailable');}}),false);
});

test('strict Google write does not send if account or connection changes during token lookup, and is single-flight',async()=>{
 const store=createVisualFeatureStore(true,true),uid='owner-fixture',email='boxtimur003@gmail.com';
 const result={signInProvider:'google.com',claims:{sub:uid,email,email_verified:true,firebase:{sign_in_provider:'google.com'}}};
 let resolve!:(r:typeof result)=>void;
 const owner={uid,email,emailVerified:true,getIdTokenResult:()=>new Promise<typeof result>(r=>{resolve=r;})};
 let current:typeof owner|null=owner,calls=0;
 function mount(){store.setVisualFeaturesConnected(true);store.acceptVisualFeature('holidayGarland',true);store.acceptVisualFeature('servicePreview',true);}
 const write=()=>store.writeVisualFeature(()=>current,'servicePreview',false,async()=>{calls++;});mount();
 const pending=write();const rejected=assert.rejects(pending,/Подключение или аккаунт изменились/);
 await assert.rejects(write());store.setVisualFeaturesConnected(false);mount();resolve(result);await rejected;assert.equal(calls,0);
 const next=write();const rejected2=assert.rejects(next,/Подключение или аккаунт изменились/);current={...owner};resolve(result);await rejected2;assert.equal(calls,0);
 const valid=write();resolve(result);await valid;assert.equal(calls,1);
});

test('generation-scoped exact leaf watches reattach after reconnect and discard delayed old callbacks',()=>{
 const store=createVisualFeatureStore(true);
 type Observer={path:string;next:(value:unknown)=>void;error:()=>void;closed:boolean};
 const observed:Observer[]=[];
 const dispose=watchVisualFeatureLeavesFixture(store,(path,next,error)=>{const entry={path,next,error,closed:false};observed.push(entry);return()=>{entry.closed=true;};});
 assert.deepEqual(observed.map(x=>x.path),['.info/connected']);
 const connection=observed[0]!;
 connection.next(true);
 assert.deepEqual(observed.map(x=>x.path),['.info/connected','visualFeatures/holidayGarland','visualFeatures/servicePreview']);
 const first=observed.slice(1,3);
 first[0]!.next(null);assert.equal(store.visualFeatures().loaded,false);
 first[1]!.next(false);assert.equal(store.visualFeatures().loaded,true);
 connection.next(false);assert.equal(store.visualFeatures().connected,false);assert.equal(store.visualFeatures().loaded,false);assert.ok(first.every(x=>x.closed));
 connection.next(true);assert.equal(store.visualFeatures().loaded,false);
 const replacement=observed.slice(3,5);assert.deepEqual(replacement.map(x=>x.path),['visualFeatures/holidayGarland','visualFeatures/servicePreview']);
 first[0]!.next(false);first[1]!.next(true);assert.equal(store.visualFeatures().loaded,false);assert.equal(store.visualFeatures().servicePreview,false);
 replacement[0]!.next(false);replacement[1]!.next(true);assert.equal(store.visualFeatures().loaded,true);
 first[0]!.error();assert.equal(store.visualFeatures().loaded,true);
 dispose();assert.ok(observed.every(x=>x.closed));assert.equal(store.visualFeatures().connected,false);assert.equal(store.visualFeatures().loaded,false);
 replacement[0]!.next(true);assert.equal(store.visualFeatures().holidayGarland,false);

});
test('late global settings acknowledgements after reconnect or replaced owner session are not reported as saved',async()=>{
 const store=createVisualFeatureStore(true),owner={uid:'owner-fixture',email:'boxtimur003@gmail.com',emailVerified:true};
 let current:typeof owner|null=owner,calls=0;
 const mount=()=>{store.setVisualFeaturesConnected(true);store.acceptVisualFeature('holidayGarland',true);store.acceptVisualFeature('servicePreview',true);};
 mount();
 let resolve!:()=>void;
 const setter=()=>{calls++;return new Promise<void>(r=>{resolve=r;});};
 const initial=store.writeVisualFeature(()=>current,'holidayGarland',false,setter);
 const settled1=assert.rejects(initial,/Подтверждение настройки потеряно/);
 store.setVisualFeaturesConnected(false);mount();resolve();await settled1;
 assert.equal(store.visualFeatures().holidayGarland,true);
 const next=store.writeVisualFeature(()=>current,'servicePreview',false,setter);
 const settled2=assert.rejects(next,/Подтверждение настройки потеряно/);
 current={...owner};resolve();await settled2;
 assert.equal(calls,2);assert.equal(store.visualFeatures().servicePreview,true);
 for(const invalid of [{...owner,uid:'timor-worker-v1'},{...owner,uid:'/'},{...owner,emailVerified:false},null]){
  current=invalid;await assert.rejects(store.writeVisualFeature(()=>current,'servicePreview',false,setter));
 }
 assert.equal(calls,2);
});
