/** Actual production renderer component, deterministic synthetic hook/DOM boundary.
 * No Electron, Firebase, real account, model, network or filesystem profile. */
import {build} from 'esbuild';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
const stage=await fs.mkdtemp(path.join(await fs.realpath(os.tmpdir()),'assistant-dock-fixture-'));
const jsx=`export const Fragment=Symbol('Fragment');export const jsx=(type,props)=>({type,props});export const jsxs=jsx;`;
const hooks=`let cursor=0,queue=[];const rows=[];const eq=(a,b)=>a&&b&&a.length===b.length&&a.every((x,i)=>Object.is(x,b[i]));export const begin=()=>{cursor=0;};export const flush=()=>{const q=queue;queue=[];for(const f of q)f()};export const useState=initial=>{const i=cursor++;if(!(i in rows))rows[i]=typeof initial==='function'?initial():initial;return [rows[i],v=>{rows[i]=typeof v==='function'?v(rows[i]):v;}];};export const useRef=initial=>{const i=cursor++;if(!(i in rows))rows[i]={current:initial};return rows[i];};export const useCallback=(fn,deps)=>{const i=cursor++;if(!rows[i]||!eq(rows[i].deps,deps))rows[i]={fn,deps};return rows[i].fn};export const useEffect=(fn,deps)=>{const i=cursor++;const old=rows[i];if(!old||!eq(old.deps,deps)){rows[i]={deps,cleanup:null};queue.push(()=>{old?.cleanup?.();rows[i].cleanup=fn()});}};`;
const entry=`
import assert from 'node:assert/strict';
import {LocalAssistantDock} from './src/renderer/components/LocalAssistantDock';
import {begin,flush} from 'react';
import {MODEL_CATALOG,LOCAL_MODEL_RUNTIME_RELEASE_READY,LOCAL_ASSISTANT_MANUAL_READONLY_READY,LOCAL_ASSISTANT_NATIVE_CLEANUP_READY,LOCAL_ASSISTANT_MANAGED_DOWNLOAD_READY,LOCAL_RAM_MUTATION_RELEASE_READY} from './src/shared/assistantModelCatalog';
const copied=[];const calls=[];let currentAccount='synthetic-account',lateReply=null;const model={name:MODEL_CATALOG[0].file,size:MODEL_CATALOG[0].size};let state={available:true,modelRuntimeReady:false,managedDownloadReady:false,mutationReady:false,settling:false,enabled:true,busy:false,model:null,canUndo:false,recovery:null,calibration:{tier:'light',recommended:'qwen-q3',eligible:['qwen-q3'],reason:'fixture'},setup:null,cachedModelId:null};
const api={state:async()=>({...state}),suspend:async()=>{},enable:async()=>({...state}),facts:async()=>({name:'Fixture',loader:'fabric',mcVersion:'1.21.1',ramMb:2048,running:false,hardware:{freeRamMb:10000,cpuThreads:8}}),pickModel:async digest=>{calls.push(['pick',digest]);state={...state,model};return {...state}},downloadModel:async id=>{calls.push(['download',id]);return {...state}},propose:async(id,q,useModel)=>{calls.push(['propose',id,q,useModel]);if(lateReply)return lateReply();return null},stop:async()=>{calls.push(['stop']);state={...state,busy:true,settling:true};},calibrate:async()=>({...state}),resetSetup:async()=>({...state}),clearModel:async()=>({...state}),draft:async()=>'',undo:async()=>{}};
Object.defineProperty(globalThis,'navigator',{configurable:true,value:{clipboard:{writeText:async text=>{copied.push(text);}}}});globalThis.window={timor:{assistant:api},addEventListener(){},removeEventListener(){},setInterval(fn){globalThis.poll=fn;return 1},clearInterval(){}};globalThis.document={hidden:false,addEventListener(){},removeEventListener(){}};
const wait=async()=>{for(let i=0;i<5;i++)await Promise.resolve()};
function render(){begin();const node=LocalAssistantDock({accountKey:currentAccount});flush();return node;}
const flat=(n,out=[])=>{if(Array.isArray(n)){for(const x of n)flat(x,out);}else if(n&&typeof n==='object'&&n.props){out.push(n);flat(n.props.children,out);}return out;};const txt=n=>Array.isArray(n)?n.map(txt).join(''):typeof n==='string'?n:n&&typeof n==='object'&&n.props?txt(n.props.children):'';
const get=(label)=>{const b=flat(render()).find(e=>e.type==='button'&&(txt(e.props.children).includes(label)||e.props['aria-label']===label));assert.ok(b,label);return b;};
const click=(label)=>{const b=get(label);assert.equal(Boolean(b.props.disabled),false,label);b.props.onClick();};
assert.equal(LOCAL_MODEL_RUNTIME_RELEASE_READY,true);assert.equal(LOCAL_ASSISTANT_MANUAL_READONLY_READY,true);assert.equal(LOCAL_ASSISTANT_NATIVE_CLEANUP_READY,false);assert.equal(LOCAL_ASSISTANT_MANAGED_DOWNLOAD_READY,false);assert.equal(LOCAL_RAM_MUTATION_RELEASE_READY,false);
render();await wait();click('Открыть локального помощника');await wait();assert.ok(get('Выбрать готовый официальный Q3').props.disabled);assert.ok(!flat(render()).some(e=>e.type==='button'&&['Ручной выбор','Проверяется'].includes(txt(e.props.children))));assert.ok(txt(render()).includes('ручной запуск Qwen сейчас недоступен'));assert.ok(txt(render()).includes('Помощник не меняет настройки ОЗУ'));assert.deepEqual(calls,[]);assert.deepEqual(copied,[]);
const manualCard=flat(render()).find(e=>e.props['aria-label']==='Ручной выбор Qwen');assert.ok(manualCard);assert.equal(manualCard.type,'div');assert.ok(flat(manualCard).some(e=>e.type==='button'&&txt(e.props.children).includes('Выбрать готовый официальный Q3')));assert.ok(!flat(manualCard).some(e=>e.type==='details'));
click('Копировать официальную ссылку');await wait();assert.deepEqual(copied,['https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct-GGUF/resolve/9217f5db79a29953eb74d5343926648285ec7e67/qwen2.5-0.5b-instruct-q3_k_m.gguf']);assert.deepEqual(calls,[]);const clipboard=navigator.clipboard;navigator.clipboard=undefined;click('Копировать официальную ссылку');await wait();assert.ok(txt(render()).includes('Не удалось скопировать ссылку'));navigator.clipboard=clipboard;assert.deepEqual(calls,[]);

// Actual stock Dock: explicit topic then card, no model/preload calls.
const guideSelect=()=>flat(render()).find(e=>e.type==='select'&&e.props['aria-label']==='Тема справки');
assert.ok(guideSelect());assert.ok(!txt(render()).includes('Локальная справка · без модели'));
guideSelect().props.onChange({target:{value:'calls'}});await wait();
assert.ok(!txt(render()).includes('Проверка передаёт тестовые данные'));click('Проверить соединение TURN');await wait();
assert.ok(txt(render()).includes('Проверка передаёт тестовые данные'));assert.ok(txt(render()).includes('Локальная справка · без модели'));assert.deepEqual(calls,[]);
guideSelect().props.onChange({target:{value:'model'}});await wait();assert.ok(!txt(render()).includes('Проверка передаёт тестовые данные'));click('Выбрать модель Q3');await wait();assert.ok(txt(render()).includes('Файл модели не изменяется')||txt(render()).includes('файл не изменяется'));assert.deepEqual(calls,[]);
guideSelect().props.onChange({target:{value:'__proto__'}});await wait();assert.ok(!txt(render()).includes('Локальная справка · без модели'));assert.deepEqual(calls,[]);
guideSelect().props.onChange({target:{value:'calls'}});await wait();click('Проверить соединение TURN');

// Explicitly inject a *synthetic* future native readiness receipt into the UI,
// never change compiled platform/feature gates or run a real model.
state={...state,modelRuntimeReady:true};globalThis.poll();await wait();assert.ok(!flat(render()).some(e=>e.type==='button'&&txt(e.props.children)==='Ручной выбор'));click('Выбрать готовый официальный Q3');await wait();assert.deepEqual(calls,[['pick',MODEL_CATALOG[0].sha256]]);assert.ok(txt(render()).includes('SHA-256 проверена'));assert.ok(get('Отключить модель (файл остаётся)'));
const field=flat(render()).find(e=>e.type==='textarea'&&e.props.placeholder==='Установи ОЗУ до 4096 МБ');assert.ok(field);field.props.onChange({target:{value:'Установи ОЗУ до 4096 МБ'}});await wait();click('Проверить точный запрос Qwen');await wait();assert.deepEqual(calls,[['pick',MODEL_CATALOG[0].sha256],['propose','fixture-instance','Установи ОЗУ до 4096 МБ',true]]);
// Pending real-runner cleanup receipt disables both new requests immediately.
state={...state,busy:true,settling:false};globalThis.poll();await wait();click('Стоп');await wait();assert.ok(get('Проверить точный запрос Qwen').props.disabled);assert.ok(get('Быстрый анализ ОЗУ без модели').props.disabled);assert.ok(get('Отключить модель (файл остаётся)').props.disabled);assert.ok(txt(render()).includes('Ожидаем завершения остановки и закрытия ресурсов предыдущей модели'));assert.ok(txt(render()).includes('Остановка запрошена; ждём завершения локальной работы.'));assert.ok(!txt(render()).includes('Остановлено.'));
// A delayed matching result from an earlier account must never display on the new account.
state={...state,busy:false,settling:true};globalThis.poll();await wait();assert.ok(get('Проверить точный запрос Qwen').props.disabled);assert.ok(get('Быстрый анализ ОЗУ без модели').props.disabled);assert.ok(get('Отключить модель (файл остаётся)').props.disabled);
state={...state,busy:false,settling:false};globalThis.poll();await wait();
let resolveLate;lateReply=()=>new Promise(r=>{resolveLate=r;});
const nextField=flat(render()).find(e=>e.type==='textarea'&&e.props.placeholder==='Установи ОЗУ до 4096 МБ');assert.ok(nextField);nextField.props.onChange({target:{value:'Установи ОЗУ до 4096 МБ'}});await wait();
click('Проверить точный запрос Qwen');await wait();assert.ok(resolveLate);
currentAccount='synthetic-next-account';render();await wait();
resolveLate({token:'stale-token',instanceId:'fixture-instance',instanceName:'STALE_OLD_ACCOUNT_OFFER',oldMb:2048,newMb:4096,usesDefault:false,source:'model',expiresAt:Date.now()+10000});await wait();
assert.ok(!txt(render()).includes('STALE_OLD_ACCOUNT_OFFER'));assert.ok(!txt(render()).includes('Предлагаемое изменение'));assert.ok(!txt(render()).includes('Проверка передаёт тестовые данные'));
assert.equal(calls.some(x=>x[0]==='download'),false);assert.equal(copied.length,1);console.log('ACTUAL AssistantDock UI: unsupported readiness fixture, manual explicit exact Q3, no automatic inference/download, managed-download disabled, drain blocks UI: PASS (synthetic state only)');
`;
try{const file=path.join(stage,'entry.mjs');await build({stdin:{contents:entry,resolveDir:process.cwd(),sourcefile:'assistant-dock-fixture.tsx'},bundle:true,format:'esm',platform:'node',outfile:file,logLevel:'error',loader:{'.css':'empty'},plugins:[{name:'synthetic-renderer-boundary',setup(b){b.onResolve({filter:/^react(?:\/jsx-runtime)?$|^lucide-react$|^\.\.\/store$/},a=>({path:a.path,namespace:'synthetic'}));b.onLoad({filter:/.*/,namespace:'synthetic'},a=>({loader:'js',contents:a.path==='react'?hooks:a.path==='react/jsx-runtime'?jsx:a.path==='../store'?`const L={selectedId:'fixture-instance',instances:[]};export const useLauncher=()=>L;`:`export const Bot=()=>null,ChevronDown=()=>null,Copy=()=>null,FileText=()=>null,FolderOpen=()=>null,Loader2=()=>null,Sparkles=()=>null,Square=()=>null,Undo2=()=>null,X=()=>null;`}));}}]});await import(pathToFileURL(file));}finally{await fs.rm(stage,{recursive:true,force:true});}
