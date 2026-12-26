/** DORMANT restricted Windows assistance adapter. No registration in index.ts, preload, or IPC.
 * Only declarative tile state from a dedicated static help surface is permitted; no pixels or capture. */
import { BrowserWindow, Menu, dialog } from 'electron';
import { currentHelpSnapshot, currentHelpAction, helpSurfaceAfterAction, helpRole, sameHelpScope, type HelpScope, type HelpSnapshot, type HelpSurfaceState, type HelpChildReady } from '../renderer/social/helpConsent';
import { HelpDeviceClient, type BrokerReply, type HelpAction, type HelpTile } from './helpDevice';
const ENABLE_HELP_NATIVE=false; // Requires separate explicit review + physical consent/stop proof before activation.
const TILES:readonly HelpTile[]=['launcher','minecraft','java','connection'];
const labels:Record<HelpTile,string>={launcher:'Лаунчер',minecraft:'Minecraft',java:'Java',connection:'Подключение'};
const HTML=`<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; frame-src 'none'; form-action 'none'; base-uri 'none'"><title>Видимая помощь Timor Launcher</title><style>body{font:16px system-ui;background:#172331;color:#e9f4fb;margin:0;padding:24px}header{background:#1b5346;padding:14px;border-radius:12px}main{display:grid;grid-template-columns:1fr 1fr;gap:14px;margin:20px 0}.tile{background:#233b50;border:2px solid #37536a;border-radius:12px;padding:24px;min-height:44px}.marked{border-color:#86d3ec}.chosen{background:#315c6e}small{color:#c3d6e5}</style><header><b id="state">Ожидается явное согласие</b><div>Shift+Esc — немедленно завершить. Мышь и клавиатура остаются вашими.</div></header><main>${TILES.map(tile=>`<div class="tile" id="${tile}">${labels[tile]}</div>`).join('')}</main><small>Доступны только безопасные подсказки в этом окне. Нет доступа к рабочему столу, файлам, аккаунтам или системному вводу.</small>`;
const URL='data:text/html;charset=utf-8,'+encodeURIComponent(HTML);
const snapshot=(r:BrokerReply):HelpSnapshot|null=>r.scope&&r.phase&&typeof r.expiresAt==='number'&&typeof r.hostHeartbeat==='number'&&typeof r.helperHeartbeat==='number'?r as HelpSnapshot:null;
export interface HelpLocalLease{isCurrent():boolean;onCreated(window:RestrictedHelpWindow):void;}
export class RestrictedHelpWindow {
 private win:BrowserWindow|null=null;private phase:'waiting'|'active'|'paused'|'ended'='waiting';private visiblePrompt=false;private generation=0;private state:HelpSnapshot|null=null;private timer:ReturnType<typeof setInterval>|null=null;private busy=false;private actionSeq=0;private surface:HelpSurfaceState={selected:null,marker:null};private offRevoked:(()=>void)|null=null;
 private constructor(private parent:BrowserWindow,private client:HelpDeviceClient,private scope:HelpScope,private lease:HelpLocalLease){}
 static async open(parent:BrowserWindow,client:HelpDeviceClient,requested:HelpSnapshot,lease:HelpLocalLease):Promise<RestrictedHelpWindow|null>{
  // Deliberately unreachable in production. No global setting or caller field can enable it.
  if(!ENABLE_HELP_NATIVE)return null;
  if(!lease.isCurrent()||process.platform!=='win32'||parent.isDestroyed()||!parent.isVisible()||!parent.isFocused()||requested.phase!=='helper-accepted'||helpRole(client.identity(),requested.scope)!=='host'||!currentHelpSnapshot(client.identity(),requested,Date.now()))return null;
  const instance=new RestrictedHelpWindow(parent,client,requested.scope,lease);const off=client.onRevoked(()=>instance.stop('auth revoked'));if(instance.phase==='ended'){off();return null;}instance.offRevoked=off;lease.onCreated(instance);if(!instance.current()){instance.stop('stale startup');return null;}return await instance.start()?instance:null;
 }
 private current():boolean{return this.phase!=='ended'&&this.lease.isCurrent()&&this.client.identity().verified&&!this.parent.isDestroyed();}
 private valid(s:HelpSnapshot|null):s is HelpSnapshot{return this.current()&&!!s&&sameHelpScope(this.scope,s.scope)&&helpRole(this.client.identity(),s.scope)==='host'&&currentHelpSnapshot(this.client.identity(),s,Date.now());}
 private ready(){const w=this.win;return this.current()&&!!w&&!w.isDestroyed()&&w.isVisible()&&w.isFocused()&&!w.isMinimized()&&w.webContents.getURL()===URL;}
 private async start():Promise<boolean>{
  try{
   const current=snapshot(await this.client.scoped('read',this.scope));if(!this.valid(current)||current.phase!=='helper-accepted'){this.stop('stale request');return false;}
   const consent=await dialog.showMessageBox(this.parent,{type:'warning',title:'Помощь владельца',message:'Разрешить владельцу видеть схему отдельного окна помощи и выбирать подсказки?',detail:'Рабочий стол, другие окна, файлы, системный ввод и пароли недоступны. Shift+Esc завершает помощь локально. При движении мыши помощь ставится на паузу.',buttons:['Отмена','Разрешить'],defaultId:0,cancelId:0,noLink:true});
   if(consent.response!==1||!this.current()||!this.parent.isVisible()||!this.parent.isFocused()){this.stop('consent cancelled');return false;}
   const w=new BrowserWindow({parent:this.parent,show:false,width:680,height:430,minWidth:480,minHeight:380,title:'Видимая помощь Timor Launcher',resizable:true,alwaysOnTop:true,skipTaskbar:false,webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false,webSecurity:true,devTools:false,partition:`help-${this.scope.generation}`,spellcheck:false}});
   this.win=w;w.webContents.setWindowOpenHandler(()=>({action:'deny'}));w.webContents.on('will-navigate',e=>e.preventDefault());
   w.webContents.session.setPermissionRequestHandler((_w,_permission,cb)=>cb(false));w.webContents.session.setPermissionCheckHandler(()=>false);
   w.on('blur',()=>{if(!this.visiblePrompt||this.phase==='active')this.stop('focus lost');});w.on('hide',()=>this.stop('hidden'));w.on('minimize',()=>this.stop('minimized'));w.on('closed',()=>this.stop('closed'));w.webContents.on('render-process-gone',()=>this.stop('render lost'));
   this.parent.on('closed',this.parentClosed);
   w.webContents.on('before-input-event',(_e,input)=>{if(input.type==='keyDown'&&input.shift&&input.key==='Escape'){this.stop('Shift+Esc');return;}this.pauseOnLocalInput();});
   w.webContents.on('before-mouse-event',()=>this.pauseOnLocalInput());
   w.setMenu(Menu.buildFromTemplate([{label:'Помощь',submenu:[{label:'Продолжить помощь',click:()=>void this.resumeVisible()},{label:'Завершить помощь (Shift+Esc)',click:()=>this.stop('local stop')}]}]));
   await w.loadURL(URL);if(!this.current()||w.isDestroyed()){this.stop('stale window');return false;}w.show();w.focus();if(!this.ready()){this.stop('not visible');return false;}
   const granted=snapshot(await this.client.scoped('consent',this.scope));if(!this.ready()||!this.valid(granted)||granted.phase!=='active'||this.phase==='ended'){this.stop('consent rejected');return false;}
   this.state=granted;this.phase='active';const epoch=++this.generation;const shown=await this.banner('Активная помощь');
   if(!shown||epoch!==this.generation||!this.ready()||!this.valid(this.state)){this.stop('stale visible grant');return false;}
   // The broker issues one-shot hints with a 1000ms TTL. Poll well within that
   // bound; do not extend the action or heartbeat lease on delayed delivery.
   this.timer=setInterval(()=>void this.tick(),250);return true;
  }catch{this.stop('startup failed');return false;}
 }
 private parentClosed=()=>this.stop('parent closed');
 private banner(text:'Активная помощь'|'Помощь на паузе'){
  this.surface={selected:null,marker:null};
  const w=this.win;if(!w||w.isDestroyed()||!this.current())return Promise.resolve(false);return w.webContents.executeJavaScript(`document.getElementById('state').textContent=${JSON.stringify(text)};document.querySelectorAll('.tile').forEach(e=>e.classList.remove('marked','chosen'))`,false).then(()=>true,()=>false);
 }
 pauseOnLocalInput(){
  if(this.phase!=='active')return;this.phase='paused';const epoch=++this.generation;void this.banner('Помощь на паузе').then(ok=>{if(!ok&&this.current())this.stop('banner failed');});
  // Do not prevent physical input, do not inject input. Local gate closes synchronously before network.
  void this.client.scoped('pause',this.scope).then(r=>{const s=snapshot(r);if(epoch!==this.generation||!this.current())return;if(this.phase==='paused'&&this.valid(s)&&s.phase==='paused')this.state=s;else if(this.phase!=='ended')this.stop('pause rejected');},()=>this.stop('transport lost'));
 }
 async resumeVisible():Promise<HelpSnapshot|null>{
  if(this.phase!=='paused'||this.visiblePrompt||!this.ready()||!this.valid(this.state))return null;
  const w=this.win!,epoch=this.generation;this.visiblePrompt=true;
  try{const r=await dialog.showMessageBox(w,{type:'question',title:'Продолжить помощь?',message:'Разрешить снова только подсказки в этом окне?',buttons:['Остаться на паузе','Продолжить'],defaultId:0,cancelId:0});
   if(r.response!==1||epoch!==this.generation||this.phase!=='paused'||!this.ready())return null;
   const s=snapshot(await this.client.scoped('resume',this.scope));if(epoch!==this.generation||this.phase!=='paused'||!this.ready()||!this.valid(s)||s.phase!=='active'){this.stop('resume rejected');return null;}
   this.state=s;this.phase='active';const resumed=++this.generation;const shown=await this.banner('Активная помощь');if(!shown||resumed!==this.generation||!this.ready()||!this.valid(this.state)){this.stop('stale resume');return null;}return s;
  }catch{this.stop('resume failed');return null;}finally{this.visiblePrompt=false;}
 }
 private async tick(){
  if(this.phase==='ended'||this.phase==='waiting')return;if(!this.ready()&&!this.visiblePrompt){this.stop('not visible');return;}if(!this.valid(this.state)){this.stop('lease expired');return;}if(this.busy)return;this.busy=true;const epoch=this.generation;
  try{const r=await (this.phase==='active'&&this.ready()?this.client.heartbeatSurface(this.scope,this.surface):this.client.scoped('heartbeat',this.scope)),s=snapshot(r);if(epoch!==this.generation||!this.current()||!this.win||this.win.isDestroyed())return;if(!this.valid(s)){this.stop('session lost');return;}this.state=s;
   if(this.phase==='active'&&s.phase!=='active'){this.stop('phase mismatch');return;}if(this.phase==='active'&&r.action)await this.applyAction(r.action);
  }catch{this.stop('transport lost');}finally{this.busy=false;}
 }
 private async applyAction(a:HelpAction){
  if(this.phase!=='active'||!this.ready()||!this.valid(this.state)||!currentHelpAction(this.scope,a,this.actionSeq,Date.now()))return;
  const epoch=this.generation;this.actionSeq=a.sequence;const w=this.win!;
  // Fixed semantic DOM marker inside the isolated static help window. No sendInputEvent, OS cursor or key injection.
  if(this.phase==='active'&&epoch===this.generation&&this.ready()){
   const applied=await w.webContents.executeJavaScript(`document.querySelectorAll('.tile').forEach(e=>e.classList.remove('marked','chosen'));document.getElementById(${JSON.stringify(a.tile)}).classList.add(${JSON.stringify(a.operation==='choose'?'chosen':'marked')})`,false).then(()=>true,()=>false);
   if(!applied){this.stop('surface failed');return;}if(epoch===this.generation&&this.phase==='active'&&this.ready())this.surface=helpSurfaceAfterAction(a);
  }
 }
 currentSnapshot():HelpSnapshot|null{return this.valid(this.state)&&(this.phase==='active'||this.phase==='paused')&&(this.ready()||(this.phase==='paused'&&this.visiblePrompt))?{...this.state,phase:this.phase}:null;}
 /** Created only by native main after independently checking the exact focused, visible child window. No renderer assertion. */
 readyAttestation():HelpChildReady|null{
  const s=this.currentSnapshot();if(!s||!this.ready()||(s.phase!=='active'&&s.phase!=='paused'))return null;
  const checkedAt=Date.now();return {v:1,kind:'native-help-child',scope:{...this.scope},phase:s.phase,localEpoch:this.generation,focused:true,checkedAt,expiresAt:checkedAt+500};
 }
 /** No raw pixels, capture APIs, system coordinates or input are available. */
 stop(_reason:string):void{
  if(this.phase==='ended')return;this.phase='ended';this.generation++;this.state=null;this.surface={selected:null,marker:null};if(this.timer)clearInterval(this.timer);this.timer=null;
  const off=this.offRevoked;this.offRevoked=null;try{off?.();}catch{/* local gate closed */}const w=this.win;this.win=null;try{this.parent.removeListener('closed',this.parentClosed);if(w&&!w.isDestroyed())w.destroy();}catch{/* local gate closed, no capture or input can resume */}
  // Best-effort notification; local permission is already closed and the window gone. Expiry is independent.
  void this.client.scoped('stop',this.scope).catch(()=>undefined);
 }
}
