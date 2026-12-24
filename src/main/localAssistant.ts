import {app,BrowserWindow,dialog,ipcMain,powerMonitor} from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {createHash} from 'node:crypto';
import {BuildAssistantSession,type AssistantTransactionAdapter} from './buildAssistant';
import {SandboxAssistantRunner,MODEL_MAX,type PickedModel} from './localAssistantRunner';
import {getSettings} from './store';
import {getInstance,instanceDir,updateInstance} from './instances';
import {isBusy} from './launch';
import {dataDir} from './paths';
import { assistantBugDraft, assistantRamLimit, type AssistantContext, type AssistantBugKind } from '../shared/buildAssistant';
import type {LocalAssistantFacts,LocalAssistantOffer,LocalAssistantState} from '../shared/assistantApi';
import {RamJournalStore,restoreRam,sameRamTarget,type RamJournal} from './assistantRamJournal';

const supported=()=>app.isPackaged&&process.platform==='win32';
class LocalAssistantHost{
 private enabled=false;
 private visible=false;
 private busy=false;
 private model:PickedModel|null=null;
 private offer:LocalAssistantOffer|null=null;
 private recovery:string|null=null;
 private readonly journal=new RamJournalStore(path.join(dataDir,'assistant-ram-journal.json'));
 private readonly planner=new BuildAssistantSession(supported(),new Set(['ram']));
 private assert():void{if(!supported()||!this.enabled||!this.visible)throw new Error('Локальный помощник отключён или окно скрыто.');}
 visibility(v:boolean):void{
  this.visible=v;
  this.planner.visibility(v&&this.enabled);
  if(!v)this.stop();
 }
 shutdown():void{this.stop();this.planner.shutdown();}
 stop():void{this.offer=null;this.planner.stop();}
 state():LocalAssistantState{
  let canUndo=false;try{canUndo=this.journal.get()?.status==='committed'}catch{this.recovery='Журнал восстановления недоступен.'}
  return {available:supported(),enabled:this.enabled,busy:this.busy,model:this.model?{name:this.model.name,size:this.model.size}:null,canUndo,recovery:this.recovery};
 }
 enable(value:boolean):LocalAssistantState{
  if(!supported()||typeof value!=='boolean')throw new Error('Только в Windows EXE.');
  if(!value){this.stop();this.model=null;}
  this.enabled=value;this.planner.visibility(this.visible&&value);
  return this.state();
 }
 async pick(win:BrowserWindow,digest:string):Promise<LocalAssistantState>{
  this.assert();if(this.busy)throw new Error('Сначала остановите текущую операцию.');
  if(typeof digest!=='string'||!/^([a-f0-9]{64}|[a-f0-9]{128})$/i.test(digest.trim()))throw new Error('Укажите SHA-256 или SHA-512 из доверенного источника модели.');
  const result=await dialog.showOpenDialog(win,{title:'Выберите локальный GGUF (до 700 МБ)',properties:['openFile'],filters:[{name:'GGUF',extensions:['gguf']}]});
  if(result.canceled)return this.state();this.assert();
  const file=result.filePaths[0];if(!file)return this.state();
  const stat=fs.lstatSync(file);
  if(!stat.isFile()||stat.isSymbolicLink()||stat.size<8||stat.size>MODEL_MAX||!file.toLowerCase().endsWith('.gguf'))throw new Error('Нужен обычный файл GGUF размером до 700 МБ.');
  const free=os.freemem();
  if(free<Math.max(3*1024**3,stat.size*4))throw new Error('Недостаточно свободной оперативной памяти для безопасного запуска.');
  const fd=fs.openSync(file,'r');try{const head=Buffer.alloc(4);fs.readSync(fd,head,0,4,0);if(head.toString('ascii')!=='GGUF')throw new Error('Файл не является GGUF.')}finally{fs.closeSync(fd)}
  this.model={path:file,name:path.basename(file),size:stat.size,digest:digest.trim().toLowerCase()};
  return this.state();
 }
 clearModel():LocalAssistantState{this.assert();this.stop();this.model=null;return this.state();}
 private context(id:string):AssistantContext{
  if(typeof id!=='string'||id.length>120)throw new Error('Не выбрана сборка.');
  const i=getInstance(id);
  const ramMb=i.ramMb??getSettings().ramMb;
  const bytes=fs.statfsSync(instanceDir(i.id));const freeDiskMb=Math.min(100000000,Math.max(0,Math.floor(bytes.bavail*bytes.bsize/1048576)));
  // Internal opaque stable key; model never sees id/name/nickname, paths or private files.
  return {build:{instanceId:createHash('sha256').update(i.id+'\0'+i.createdAt).digest('hex'),mcVersion:i.mcVersion,loader:i.loader,loaderVersion:i.loaderVersion,ramMb,nickname:'Player',options:{},installedSha1:[],occupiedFiles:[],running:isBusy(id)},
   hardware:{totalRamMb:Math.floor(os.totalmem()/1048576),freeRamMb:Math.floor(os.freemem()/1048576),cpuThreads:Math.min(512,Math.max(1,os.availableParallelism())),gpuTier:'unknown',freeDiskMb},candidates:[]};
 }
 facts(id:string):LocalAssistantFacts{
  this.assert();const c=this.context(id),i=getInstance(id);
  return {name:i.name,mcVersion:i.mcVersion,loader:i.loader,ramMb:c.build.ramMb,hardware:c.hardware,running:c.build.running};
 }
 async propose(id:string,text:string,useModel:boolean):Promise<LocalAssistantOffer|null>{
  this.assert();if(this.busy)throw new Error('ИИ уже занят.');
  const ctx=this.context(id),i=getInstance(id);if(ctx.build.running)throw new Error('Закройте Minecraft перед изменениями.');
  if(typeof text!=='string'||text.length>1800||typeof useModel!=='boolean')throw new Error('Слишком длинный запрос.');
  if(useModel&&(!this.model||os.freemem()<Math.max(3*1024**3,this.model.size*4)))throw new Error('Выберите модель и освободите ОЗУ.');
  this.offer=null;this.busy=true;
  try{
   const preview=useModel
    ?await this.planner.propose(text+'\nДоступно только предложение ram: mb, кратное 256. Другие действия запрещены.',ctx,new SandboxAssistantRunner(this.model!))
    :this.planner.deterministic(ctx);
   if(!preview)return null;
   const a=preview.plan.actions[0];if(a?.kind!=='ram'||preview.plan.actions.length!==1){this.stop();return null;}
   this.offer={token:preview.token,instanceId:id,instanceName:i.name,oldMb:ctx.build.ramMb,newMb:a.mb,usesDefault:i.ramMb===null,expiresAt:preview.expiresAt,source:useModel?'model':'baseline'};
   return this.offer;
  }finally{this.busy=false;}
 }
 async apply(id:string,token:string):Promise<void>{
  this.assert();if(this.busy||!this.offer||id!==this.offer.instanceId||token!==this.offer.token)throw new Error('Подтверждение устарело.');
  const offer=this.offer;this.offer=null;const old=getInstance(id);
  if((old.ramMb??getSettings().ramMb)!==offer.oldMb||(old.ramMb===null)!==offer.usesDefault)throw new Error('Настройки изменились; повторите анализ.');
  if(this.journal.get()?.status==='prepared')throw new Error('Сначала завершите восстановление предыдущей операции.');
  const snapshot:RamJournal={version:1,status:'prepared',target:{id:old.id,createdAt:old.createdAt,mcVersion:old.mcVersion,loader:old.loader,loaderVersion:old.loaderVersion},before:old.ramMb,after:offer.newMb};
  const expectOld=()=>{const i=getInstance(id);if(isBusy(id)||!sameRamTarget(i,snapshot.target)||i.ramMb!==snapshot.before)throw new Error('Сборка изменилась или запущена.');};
  const adapter:AssistantTransactionAdapter<RamJournal>={
   context:async()=>this.context(id),
   revalidate:async(a,c)=>{expectOld();if(a.kind!=='ram'||a.mb!==snapshot.after||a.mb>assistantRamLimit(c.hardware))throw new Error('Изменение не разрешено.');},
   snapshot:async()=>{expectOld();this.journal.put(snapshot);return snapshot;},
   apply:async(a,_ctx,signal)=>{expectOld();if(signal.aborted||a.kind!=='ram')throw new Error('Остановлено.');updateInstance(id,{ramMb:a.mb});},
   commit:async(j,signal)=>{if(signal.aborted)throw new Error('Остановлено.');this.journal.put({...j,status:'committed'});},
   rollback:async(j)=>{this.restore(j);},
  };
  this.busy=true;
  try{await this.planner.apply(token,adapter);}finally{this.busy=false;}
 }
 private restore(j:RamJournal):void{
  const cur=getInstance(j.target.id);
  const result=restoreRam(cur,j);
  if(isBusy(cur.id)||result==='conflict')throw new Error('Настройки изменены или Minecraft запущен. Ничего не перезаписано.');
  if(result==='restore')updateInstance(cur.id,{ramMb:j.before});
  this.journal.clear();
 }
 undo():void{this.assert();if(this.busy)throw new Error('Операция выполняется.');
  const j=this.journal.get();if(!j||j.status!=='committed')throw new Error('Нет изменений для отмены.');
  this.restore(j);
 }
 recover():void{
  if(!supported())return;
  try{const j=this.journal.get();if(j?.status==='prepared'){this.restore(j);this.recovery='Незавершённое изменение ОЗУ отменено.';}}
  catch{this.recovery='Не удалось автоматически восстановить ОЗУ. Проверьте настройки сборки; ничего не перезаписано.';}
  // Explicitly scoped incomplete temporary copies only; never selected source models.
  const base=path.join(dataDir,'assistant-temp');
  try{for(const ent of fs.readdirSync(base,{withFileTypes:true}))if(ent.isDirectory()&&!ent.isSymbolicLink()&&/^inference-[A-Za-z0-9]{6}$/.test(ent.name))fs.rmSync(path.join(base,ent.name),{recursive:true,force:true});}catch{/* optional temp directory */}
 }
 draft(id:string,kind:AssistantBugKind):string{this.assert();return assistantBugDraft(kind,app.getVersion(),getInstance(id).mcVersion);}
}
let host:LocalAssistantHost|null=null;
export function registerLocalAssistant(getWin:()=>BrowserWindow|null):void{
 host=new LocalAssistantHost();host.recover();
 const h=host;
 const register=<A extends unknown[],R>(channel:string,fn:(...args:A)=>R|Promise<R>)=>ipcMain.handle('assistant:'+channel,async(e,...args)=>{
  try{
   const win=getWin();
   if(!win||win.isDestroyed()||e.sender!==win.webContents||e.senderFrame!==win.webContents.mainFrame)throw new Error('Запрос не из главного окна.');
   return {ok:true,data:await fn(...args as A)};
  }catch(error){return {ok:false,error:error instanceof Error?error.message:'Операция не выполнена.'};}
 });
 register('state',()=>h.state());register('enable',(v:boolean)=>h.enable(v));
 register('pickModel',(hash:string)=>{const w=getWin();if(!w)throw new Error('Окно закрыто.');return h.pick(w,hash);});
 register('clearModel',()=>h.clearModel());register('facts',(id:string)=>h.facts(id));
 register('propose',(id:string,q:string,m:boolean)=>h.propose(id,q,m));register('apply',(id:string,t:string)=>h.apply(id,t));
 register('undo',()=>h.undo());register('stop',()=>h.stop());register('draft',(id:string,k:AssistantBugKind)=>h.draft(id,k));
 app.on('before-quit',()=>h.shutdown());powerMonitor.on('suspend',()=>h.visibility(false));powerMonitor.on('lock-screen',()=>h.visibility(false));
 const restoreVisibility=()=>{const w=getWin();h.visibility(!!w&&!w.isDestroyed()&&w.isVisible()&&!w.isMinimized())};
 powerMonitor.on('resume',restoreVisibility);powerMonitor.on('unlock-screen',restoreVisibility);
}
export function bindLocalAssistantWindow(win:BrowserWindow):void{
 const visible=()=>host?.visibility(win.isVisible()&&!win.isMinimized());
 win.on('show',visible);win.on('restore',visible);win.on('hide',()=>host?.visibility(false));win.on('minimize',()=>host?.visibility(false));
 win.on('close',()=>host?.visibility(false));win.on('closed',()=>host?.visibility(false));win.webContents.on('render-process-gone',()=>host?.visibility(false));
}
