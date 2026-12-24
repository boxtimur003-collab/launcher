/** Ephemeral diagnostics, no raw UA, device IDs/labels, model, IP or history. */
export const SESSION_HEARTBEAT_MS=25000;
export const SESSION_RECENT_MS=120000;
export const SESSION_DISPLAY_MS=300000;
export const ACTIVITY_TTL_MS=32000;
const platforms=new Set(['Android','iPhone','iPad','Windows','Mac','Linux','Другое']);
const browsers=new Set(['Chrome','Firefox','Safari','Edge','Opera','Другое','—']);
const statuses=new Set(['granted','denied','prompt','notGranted','unknown']);
export function coarseDevice(ua,surface='web',nativePlatform=''){
 const text=String(ua||'');
 const platform=nativePlatform==='android'||/Android/i.test(text)?'Android':nativePlatform==='ios'||/iPhone|iPod/i.test(text)?'iPhone':/iPad/i.test(text)?'iPad':/Windows/i.test(text)?'Windows':/Macintosh|Mac OS/i.test(text)?'Mac':/Linux/i.test(text)?'Linux':'Другое';
 const browser=surface==='app'?'—':/Edg\//i.test(text)?'Edge':/OPR\//i.test(text)?'Opera':/Firefox|FxiOS/i.test(text)?'Firefox':/Chrome|CriOS/i.test(text)?'Chrome':/Safari/i.test(text)?'Safari':'Другое';
 return {platform,browser,surface:surface==='app'?'app':'web'};
}
export function normalizePermission(value){return statuses.has(value)?value:'unknown'}
export function permissionLabel(value){
 return {granted:'Разрешено',denied:'Заблокировано',prompt:'Не запрашивалось',notGranted:'Не выдано',unknown:'Неизвестно'}[normalizePermission(value)];
}
export async function inspectPermissions(navigatorObject=navigator){
 const read=async name=>{try{return normalizePermission((await navigatorObject.permissions.query({name})).state)}catch{return'unknown'}};
 const [mic,cam]=await Promise.all([read('microphone'),read('camera')]);return {mic,cam};
}
export function activityLabel(at,now=Date.now(),connected=false){
 if(typeof at!=='number'||!Number.isFinite(at)||at>now+10000)return connected?'Подключён · активность неизвестна':'Не в сети';
 const age=Math.max(0,now-at);
 if(age<ACTIVITY_TTL_MS)return 'В сети';
 const seconds=Math.floor(age/1000);
 if(seconds<60)return 'Был(а) в сети '+Math.floor(seconds/10)*10+' сек назад';
 const minutes=Math.floor(seconds/60);
 if(minutes<60)return 'Был(а) в сети '+minutes+' мин назад';
 if(minutes<1440)return 'Был(а) в сети '+Math.floor(minutes/60)+' ч назад';
 return 'Был(а) в сети давно';
}
export function activityOnline(at,now=Date.now()){return typeof at==='number'&&Number.isFinite(at)&&at<=now+10000&&now-at<ACTIVITY_TTL_MS}
export function cleanSession(value,now=Date.now()){
 if(!value||typeof value!=='object'||!Number.isFinite(value.at)||value.at>now+10000||now-value.at>SESSION_DISPLAY_MS)return null;
 if(!platforms.has(value.platform)||!browsers.has(value.browser)||!['app','web'].includes(value.surface))return null;
 return {name:typeof value.name==='string'?value.name.slice(0,32):'Пользователь',platform:value.platform,browser:value.browser,surface:value.surface,foreground:value.foreground===true,at:value.at,mic:normalizePermission(value.mic),cam:normalizePermission(value.cam)};
}
export function sessionActivityLabel(row,now=Date.now()){
 if(row?.foreground&&activityOnline(row.at,now))return 'Открыт сейчас';
 const age=Math.max(0,now-(row?.at??now));
 if(age<10000)return 'Активен только что';
 if(age<60000)return 'Активен '+Math.floor(age/10000)*10+' сек назад';
 return 'Активен '+Math.floor(age/60000)+' мин назад';
}
export function canPromptSession(row,now=Date.now()){return Boolean(row?.foreground&&Number.isFinite(row.at)&&row.at<=now+10000&&now-row.at<SESSION_RECENT_MS)}
const sessionId=()=>{const bytes=crypto.getRandomValues(new Uint8Array(16));return Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('')};
/**
 * Single ephemeral session per process/tab. Transport handles Firebase references.
 * No recording and no device enumeration. Hidden tabs publish once then stop
 * their heartbeat; an existing voice transport is never disconnected by us.
 */
export function startDeviceSession({name,device,transport,readPermissions=inspectPermissions,onPrompt=()=>{},now=Date.now,publishActivity=true}){
 const sid=sessionId();let live=true,connected=false,generation=0,timer,expires,request=null,previousForeground=false,last={mic:'unknown',cam:'unknown'};
 const clear=()=>{clearTimeout(timer);clearTimeout(expires)};
 // Electron disables background throttling for calls; rely on focus as well
 // so hidden/minimized windows do not keep looking active.
 const visible=()=>document.visibilityState==='visible'&&(typeof document.hasFocus!=='function'||document.hasFocus());
 const showPrompt=()=>{
  clearTimeout(expires);
  const age=now()-(request?.at??0);
  const valid=live&&connected&&visible()&&Number.isFinite(request?.at)&&age>=-10000&&age<SESSION_RECENT_MS;
  onPrompt(valid?sid:null);
  if(valid)expires=setTimeout(showPrompt,Math.max(50,SESSION_RECENT_MS-age));
 };
 const run=async()=>{
  clearTimeout(timer);
  if(!connected||!live)return;
  const epoch=++generation,foreground=visible(),touch=foreground||previousForeground;
  previousForeground=foreground;
  if(foreground){try{last=await readPermissions()}catch{}}
  if(!live||!connected||epoch!==generation)return;
  const row={...device,name:String(name||'Пользователь').slice(0,32),foreground,at:transport.timestamp(),mic:normalizePermission(last.mic),cam:normalizePermission(last.cam)};
  void Promise.resolve(transport.write(sid,row)).catch(()=>{});
  if(publishActivity&&touch)void Promise.resolve(transport.touchActivity()).catch(()=>{});
  showPrompt();
  if(foreground)timer=setTimeout(()=>void run(),SESSION_HEARTBEAT_MS);
 };
 const offPrompt=transport.watchPrompt(sid,value=>{request=value;showPrompt()});
 const offConnection=transport.watchConnection(async yes=>{
  connected=false;generation++;clear();showPrompt();
  if(!yes||!live)return;
  const epoch=generation;
  try{await transport.registerDisconnect(sid)}catch{return}
  if(!live||epoch!==generation)return;
  connected=true;void run();
 });
 const refresh=()=>{if(visible())void run()};
 const visibility=()=>{showPrompt();void run()};
 document.addEventListener('visibilitychange',visibility);
 window.addEventListener('focus',visibility);window.addEventListener('blur',visibility);window.addEventListener('tc-diag',refresh);
 return {
  sid,refresh,
  dismiss:()=>{request=null;showPrompt();return Promise.resolve(transport.dismiss(sid)).catch(()=>{})},
  stop:()=>{if(!live)return;live=false;generation++;clear();offConnection();offPrompt();onPrompt(null);document.removeEventListener('visibilitychange',visibility);window.removeEventListener('focus',visibility);window.removeEventListener('blur',visibility);window.removeEventListener('tc-diag',refresh);void Promise.resolve(transport.remove(sid)).catch(()=>{})}
 };
}

/** Fail closed on old boolean markers, malformed leases, network errors or expiry. */
export function diagnosticLeaseUntil(value,now=Date.now()){
 if(value?.schema!==1||value.enabled!==true||!Number.isFinite(value.until)||value.until<=now||value.until>now+180000)return 0;
 return value.until;
}
export function watchDiagnosticLease(subscribe,notify,now=Date.now){
 let live=true,timer;
 const update=value=>{
  clearTimeout(timer);
  if(!live)return;
  const until=diagnosticLeaseUntil(value,now());
  notify(until>0);
  if(until)timer=setTimeout(()=>{if(live)update(value)},Math.max(1,until-now()));
 };
 const off=subscribe(update,()=>update(null));
 return ()=>{live=false;clearTimeout(timer);off()};
}
