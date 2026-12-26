import {LOCAL_MODEL_RUNTIME_RELEASE_READY,LOCAL_ASSISTANT_NATIVE_CLEANUP_READY} from '../shared/assistantModelCatalog';
import { BrowserWindow, protocol, session } from 'electron';
import fsp from 'node:fs/promises';
import { Readable } from 'node:stream';
import {finished} from 'node:stream/promises';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import type { LocalPlannerRunner } from './buildAssistant';
import {awaitAssistantOwnedOperation,awaitAssistantCleanupStep,ASSISTANT_NATIVE_DISPOSAL_DEADLINE_MS,type AssistantOwnedBoundary} from './assistantOwnedOperation';
import {AssistantCleanupFailure} from './assistantInferenceDrain';
import { createAssistantTemp,verifyAssistantTemp,openVerifiedAssistantTemp } from './assistantTemp';
import { dataDir } from './paths';

export const MODEL_MAX = 700*1024*1024;
export const LOCAL_AI_SCHEME='timor-ai';
/** Call before Electron ready. Only an isolated, memory-only session registers a handler. */
export function registerLocalAiScheme():void{
 protocol.registerSchemesAsPrivileged([{scheme:LOCAL_AI_SCHEME,privileges:{standard:true,secure:true,supportFetchAPI:true,corsEnabled:true}}]);
}
export interface PickedModel { path:string; name:string; size:number; digest:string }
const root=path.join(__dirname,'../renderer');
const csp="default-src 'none'; script-src 'self' 'wasm-unsafe-eval' blob:; worker-src 'self' blob:; connect-src 'self' blob:; img-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'";
const headers={'Content-Security-Policy':csp,'Cross-Origin-Opener-Policy':'same-origin','Cross-Origin-Embedder-Policy':'require-corp','Cross-Origin-Resource-Policy':'same-origin','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'};
const denied=()=>new Response('Not found',{status:404,headers});
/** Local model weight is the only private file this process may read. No preload, network or credentials. */
export class SandboxAssistantRunner implements LocalPlannerRunner{
 private win:BrowserWindow|null=null;
 private stopped=false;
 private readonly lifetime=new AbortController();
 constructor(private readonly model:PickedModel,private readonly mode:'ram'|'diagnosis'='ram'){}
 stop():void{
   this.stopped=true;this.lifetime.abort();
   if(this.win&&!this.win.isDestroyed()){this.win.destroy();if(!this.win.isDestroyed())throw new AssistantCleanupFailure();}
   this.win=null;
 }
 async generate(prompt:string,callerSignal:AbortSignal):Promise<string>{
  const signal=AbortSignal.any([callerSignal,this.lifetime.signal]);
  if(!LOCAL_MODEL_RUNTIME_RELEASE_READY||!LOCAL_ASSISTANT_NATIVE_CLEANUP_READY)throw new Error('Локальная модель пока проходит проверку Windows.');
  if(signal.aborted||this.stopped)throw new Error('ИИ остановлен.');
  const temp=await createAssistantTemp(dataDir,this.model.size);
  let isolated:Electron.Session|null=null;
  let openingModel:Promise<Readable>|null=null;
  let output:string|undefined,failed=false,failure:unknown,disposed=false,boundaryClosed=true;
  try{
   if(signal.aborted||this.stopped)throw new Error('ИИ остановлен.');
   const stat=await fsp.lstat(this.model.path,{bigint:true});
   if(!stat.isFile()||stat.isSymbolicLink()||stat.size!==BigInt(this.model.size)||stat.size>BigInt(MODEL_MAX))throw new Error('Файл модели изменился.');
   // Capture source and destination descriptors, never reopen the staged copy by path.
   const source=await fsp.open(this.model.path,'r');try{const opened=await source.stat({bigint:true});if(!opened.isFile()||opened.dev!==stat.dev||opened.ino!==stat.ino||opened.size!==stat.size)throw new Error('Файл модели изменился.');await temp.check();
    const buffer=Buffer.allocUnsafe(Math.min(1024*1024,this.model.size));let offset=0;
    while(offset<this.model.size){if(signal.aborted||this.stopped)throw new Error('ИИ остановлен.');const {bytesRead}=await source.read(buffer,0,Math.min(buffer.length,this.model.size-offset),offset);if(!bytesRead)throw Error('Файл модели изменился.');let written=0;while(written<bytesRead){const {bytesWritten}=await temp.handle.write(buffer,written,bytesRead-written,offset+written);if(!bytesWritten)throw Error('Не удалось записать модель.');written+=bytesWritten;}offset+=bytesRead;}await temp.check();
   }finally{await source.close();}
   await temp.handle.sync();const verified=await verifyAssistantTemp(temp,this.model.size,this.model.digest,signal);
   if(signal.aborted||this.stopped)throw new Error('ИИ остановлен.');
   const partition='timor-assistant-'+randomUUID();
   isolated=session.fromPartition(partition,{cache:false});
   isolated.setPermissionRequestHandler((_w,_p,cb)=>cb(false));
   isolated.setPermissionCheckHandler(()=>false);
   isolated.webRequest.onBeforeRequest((d,cb)=>cb({cancel:!(d.url.startsWith(LOCAL_AI_SCHEME+'://local/')||d.url.startsWith('blob:'+LOCAL_AI_SCHEME+'://local/'))}));
   let servedModel=false;
   isolated.protocol.handle(LOCAL_AI_SCHEME,async req=>{
    try{
     if(req.method!=='GET'||signal.aborted||this.stopped)return denied();
     const url=new URL(req.url);
     if(url.hostname!=='local'||url.search||url.hash)return denied();
     if(url.pathname==='/model'){
       if(servedModel)return denied();servedModel=true;
       openingModel=openVerifiedAssistantTemp(temp,verified,signal);
       const stream=await openingModel;
       if(signal.aborted||this.stopped){stream.destroy();return denied();}
       const body=Readable.toWeb(stream) as unknown as ReadableStream<Uint8Array>;
       return new Response(body,{headers:{...headers,'Content-Type':'application/octet-stream','Content-Length':String(this.model.size)}});
     }
     let file:string,type:string;
     if(url.pathname==='/assistant-inference.html'){file=path.join(root,'assistant-inference.html');type='text/html; charset=utf-8';}
     else if(/^\/assets\/(?:assistant|assistantCrash|modulepreload-polyfill|wllama)-[A-Za-z0-9_-]+\.(?:js|wasm)$/.test(url.pathname)){
      file=path.join(root,url.pathname.slice(1));type=file.endsWith('.wasm')?'application/wasm':'text/javascript';
     }else return denied();
     const data=await fsp.readFile(file);return new Response(new Uint8Array(data),{headers:{...headers,'Content-Type':type}});
    }catch{return denied();}
   });
   const win=new BrowserWindow({show:false,skipTaskbar:true,webPreferences:{session:isolated,contextIsolation:true,nodeIntegration:false,sandbox:true,webSecurity:true,backgroundThrottling:false,devTools:false}});
   this.win=win;
   win.webContents.setWindowOpenHandler(()=>({action:'deny'}));
   win.webContents.on('will-navigate',e=>e.preventDefault());
   const contents=win.webContents;
   const boundary:AssistantOwnedBoundary={
    dead:()=>win.isDestroyed()||contents.isDestroyed(),
    subscribe:closed=>{win.once('closed',closed);contents.once('destroyed',closed);contents.once('render-process-gone',closed);return()=>{win.removeListener('closed',closed);contents.removeListener('destroyed',closed);contents.removeListener('render-process-gone',closed);};},
   };
   await awaitAssistantOwnedOperation(signal,boundary,()=>win.loadURL(LOCAL_AI_SCHEME+'://local/assistant-inference.html'));
   if(signal.aborted||this.stopped||boundary.dead())throw new Error('ИИ остановлен.');
   const result:unknown=await awaitAssistantOwnedOperation(signal,boundary,()=>contents.executeJavaScript('window.runLocalAssistant('+JSON.stringify(prompt)+','+JSON.stringify(this.mode)+')',false));
   if(signal.aborted||this.stopped||typeof result!=='string')throw new Error('ИИ остановлен или не вернул ответ.');
   output=result;
  }catch(error){failed=true;failure=error;}
  finally{
   try{this.stop();if(isolated)isolated.protocol.unhandle(LOCAL_AI_SCHEME);}
   catch{boundaryClosed=false;}
   let streamClosed=false;
   try{
    // One captured model stream only. Cancellation of renderer IPC alone is
    // not proof that its underlying file reads have settled.
    const stream=openingModel?await awaitAssistantCleanupStep(()=>openingModel!.catch(()=>null)):null;
    if(stream){
     const waitFinished=new AbortController();
     const drained=finished(stream,{cleanup:true,signal:waitFinished.signal}).catch(()=>undefined);
     let onClose:()=>void=()=>undefined;
     const closed=stream.closed?Promise.resolve():new Promise<void>(resolve=>{onClose=resolve;stream.once('close',onClose);});
     try{stream.destroy();await awaitAssistantCleanupStep(()=>Promise.all([drained,closed]));}
     finally{waitFinished.abort();stream.removeListener('close',onClose);}
     streamClosed=stream.closed;
    }else streamClosed=true;
    if(!streamClosed)boundaryClosed=false;
   }catch{boundaryClosed=false;}
   // Do not touch the captured file if its read stream is not confirmed closed.
   if(streamClosed)try{disposed=await awaitAssistantCleanupStep(()=>temp.dispose(),ASSISTANT_NATIVE_DISPOSAL_DEADLINE_MS);}catch{disposed=false;}
   if(isolated)try{await awaitAssistantCleanupStep(()=>isolated!.clearStorageData());}catch{boundaryClosed=false;}
   // A cleanup timeout is classified failure; the host drain latches and
   // never admits more inference this process. No path deletion fallback.
  }
  if(!disposed||!boundaryClosed)throw new AssistantCleanupFailure();
  if(failed)throw failure;
  if(output===undefined)throw new Error('ИИ не вернул ответ.');
  return output;
 }
}
