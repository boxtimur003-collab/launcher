/** Experimental offline planner: an untrusted model may only suggest typed, bounded actions. */
import { BUILD_FOLDERS, isBuildFilename, type BuildFolder } from './buildManifest';
import { LOADERS, type Loader } from './types';
const ID=/^[A-Za-z0-9_-]{1,128}$/;
const VERSION=/^[A-Za-z0-9][A-Za-z0-9_.-]{0,59}$/;
const HASH1=/^[a-f0-9]{40}$/, HASH512=/^[a-f0-9]{128}$/;
const NICK=/^[A-Za-z0-9_]{3,16}$/;
const obj=(x:unknown):x is Record<string,unknown>=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const exact=(x:Record<string,unknown>,keys:string[])=>Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const int=(x:unknown,min:number,max:number):x is number=>Number.isSafeInteger(x)&&Number(x)>=min&&Number(x)<=max;
export const AI_MAX_CONTEXT_CANDIDATES=32;
export const AI_MAX_ACTIONS=6;
export const AI_MAX_PROMPT=2000;
export const AI_MAX_RESPONSE=8000;
export interface AssistantHardware { totalRamMb:number; freeRamMb:number; cpuThreads:number; gpuTier:'unknown'|'integrated'|'discrete'; freeDiskMb:number }
export interface AssistantCandidate { id:string; projectId:string; versionId:string; mcVersion:string; loader:Loader; folder:BuildFolder; filename:string; size:number; sha1:string; sha512:string; noMissingDeps:true }
export const OPTION_KEYS=['renderDistance','simulationDistance','maxFps','graphicsMode','particles'] as const;
export type AssistantOptionKey=typeof OPTION_KEYS[number];
export interface AssistantBuild { instanceId:string; mcVersion:string; loader:Loader; loaderVersion:string|null; ramMb:number; nickname:string; options:Partial<Record<AssistantOptionKey,number|string>>; installedSha1:string[]; occupiedFiles:string[]; running:boolean }
export interface AssistantContext { build:AssistantBuild; hardware:AssistantHardware; candidates:AssistantCandidate[] }
export type AssistantAction=
 | {kind:'ram';mb:number}
 | {kind:'nickname';value:string}
 | {kind:'option';key:AssistantOptionKey;value:string|number}
 | {kind:'add';candidateId:string};
export interface AssistantProposal { version:1; actions:AssistantAction[] }
export function assistantRamLimit(h:AssistantHardware):number{
  return Math.max(0,Math.floor(Math.min(65_536,h.totalRamMb*0.70,h.totalRamMb-2048,h.freeRamMb-1024)/256)*256);
}
export function assistantOption(key:unknown,value:unknown):boolean{
 switch(key){
  case 'renderDistance':return int(value,2,24);
  case 'simulationDistance':return int(value,2,12);
  case 'maxFps':return int(value,30,240);
  case 'graphicsMode':return value==='fast'||value==='fancy';
  case 'particles':return value==='minimal'||value==='decreased'||value==='all';
  default:return false;
 }
}
/** This receives only main-process facts, never model-provided hardware or provider metadata. */
export function safeAssistantContext(raw:unknown):AssistantContext|null{
 if(!obj(raw)||!exact(raw,['build','hardware','candidates'])||!obj(raw.build)||!obj(raw.hardware)||!Array.isArray(raw.candidates)||raw.candidates.length>AI_MAX_CONTEXT_CANDIDATES)return null;
 const b=raw.build,h=raw.hardware;
 if(!exact(b,['instanceId','mcVersion','loader','loaderVersion','ramMb','nickname','options','installedSha1','occupiedFiles','running'])||
 !exact(h,['totalRamMb','freeRamMb','cpuThreads','gpuTier','freeDiskMb'])||
 typeof b.instanceId!=='string'||!ID.test(b.instanceId)||typeof b.mcVersion!=='string'||!VERSION.test(b.mcVersion)||
 !LOADERS.includes(b.loader as Loader)||(b.loader==='vanilla'?b.loaderVersion!==null:typeof b.loaderVersion!=='string'||!VERSION.test(b.loaderVersion))||
 !int(b.ramMb,256,262144)||typeof b.nickname!=='string'||!NICK.test(b.nickname)||typeof b.running!=='boolean'||!obj(b.options)||
 Object.entries(b.options).some(([k,v])=>!assistantOption(k,v))||
 !Array.isArray(b.installedSha1)||b.installedSha1.length>400||!b.installedSha1.every(x=>typeof x==='string'&&HASH1.test(x))||
 !Array.isArray(b.occupiedFiles)||b.occupiedFiles.length>400||!b.occupiedFiles.every(x=>{if(typeof x!=='string')return false;const [folder,name,...rest]=x.split('/');return !rest.length&&BUILD_FOLDERS.includes(folder as BuildFolder)&&isBuildFilename(name,folder as BuildFolder);})||
 !int(h.totalRamMb,512,1048576)||!int(h.freeRamMb,0,h.totalRamMb)||!int(h.cpuThreads,1,512)||!['unknown','integrated','discrete'].includes(h.gpuTier as string)||!int(h.freeDiskMb,0,100000000))return null;
 const candidates:AssistantCandidate[]=[];
 const ids=new Set<string>();
 for(const c of raw.candidates){
  if(!obj(c)||!exact(c,['id','projectId','versionId','mcVersion','loader','folder','filename','size','sha1','sha512','noMissingDeps'])||
   typeof c.id!=='string'||!ID.test(c.id)||ids.has(c.id)||typeof c.projectId!=='string'||!ID.test(c.projectId)||typeof c.versionId!=='string'||!ID.test(c.versionId)||
   c.mcVersion!==b.mcVersion||c.loader!==b.loader||!BUILD_FOLDERS.includes(c.folder as BuildFolder)||!isBuildFilename(c.filename,c.folder as BuildFolder)||
   (c.folder==='mods'&&(b.loader==='vanilla'||/^timor-/i.test(c.filename)))||!int(c.size,1,2*1024**3)||
   typeof c.sha1!=='string'||!HASH1.test(c.sha1)||typeof c.sha512!=='string'||!HASH512.test(c.sha512)||c.noMissingDeps!==true)return null;
  ids.add(c.id); candidates.push(c as unknown as AssistantCandidate);
 }
 return structuredClone({build:b as unknown as AssistantBuild,hardware:h as unknown as AssistantHardware,candidates});
}
/** Validates exact schema, rejects unknown actions/keys, conflicts or unmet disk/hardware constraints. */
export function parseAssistantProposal(raw:string,context:AssistantContext):AssistantProposal|null{
 if(typeof raw!=='string'||raw.length>AI_MAX_RESPONSE)return null;
 const ctx=safeAssistantContext(context);if(!ctx||ctx.build.running)return null;
 let v:unknown;try{v=JSON.parse(raw);}catch{return null;}
 if(!obj(v)||!exact(v,['version','actions'])||v.version!==1||!Array.isArray(v.actions)||v.actions.length<1||v.actions.length>AI_MAX_ACTIONS)return null;
 const actions:AssistantAction[]=[],seen=new Set<string>(),files=new Set(ctx.build.occupiedFiles.map(x=>x.normalize('NFC').toLowerCase()));
 let bytes=0;
 for(const a of v.actions){
  if(!obj(a)||typeof a.kind!=='string')return null;
  let key=a.kind;
  switch(a.kind){
   case 'ram':if(!exact(a,['kind','mb'])||!int(a.mb,1024,assistantRamLimit(ctx.hardware))||a.mb%256||a.mb===ctx.build.ramMb)return null;actions.push({kind:'ram',mb:a.mb});break;
   case 'nickname':if(!exact(a,['kind','value'])||typeof a.value!=='string'||!NICK.test(a.value)||a.value===ctx.build.nickname)return null;actions.push({kind:'nickname',value:a.value});break;
   case 'option':if(!exact(a,['kind','key','value'])||!assistantOption(a.key,a.value)||ctx.build.options[a.key as AssistantOptionKey]===a.value)return null;
    key+=':'+String(a.key);actions.push({kind:'option',key:a.key as AssistantOptionKey,value:a.value as string|number});break;
   case 'add':{
    if(!exact(a,['kind','candidateId'])||typeof a.candidateId!=='string')return null;
    const c=ctx.candidates.find(c=>c.id===a.candidateId);if(!c||ctx.build.installedSha1.includes(c.sha1))return null;
    const file=(c.folder+'/'+c.filename).normalize('NFC').toLowerCase();if(files.has(file))return null;
    files.add(file);bytes+=c.size;key+=':'+c.id;actions.push({kind:'add',candidateId:c.id});break;
   }
   default:return null;
  }
  if(seen.has(key))return null;seen.add(key);
 }
 if(bytes>Math.max(0,ctx.hardware.freeDiskMb-1024)*1024**2)return null;
 return {version:1,actions};
}
/** Model input contains no account ID, local paths, IPs, logs, device IDs or unrestricted configs. */
export function assistantPrompt(userText:string,context:AssistantContext,allowedKinds?:ReadonlySet<AssistantAction["kind"]>):string{
 const c=safeAssistantContext(context);if(!c||typeof userText!=='string'||userText.length>AI_MAX_PROMPT)throw new Error('Invalid bounded assistant input');
 const {build,hardware,candidates}=c;
 const allowed=['ram(mb)','nickname(value)','option(key,value)','add(candidateId)'].filter(k=>!allowedKinds||allowedKinds.has(k.split('(')[0] as AssistantAction['kind'])).join(', ');
 return JSON.stringify({instruction:'Верни только JSON {"version":1,"actions":[...]} с предложениями, не командами. Разрешено только '+allowed+'. Не выдумывай файлы и не исполняй команды. Если нет безопасного предложения, верни пустой список.',request:userText,
  facts:{mcVersion:build.mcVersion,loader:build.loader,loaderVersion:build.loaderVersion,ramMb:build.ramMb,hardware,...(!allowedKinds||allowedKinds.has('option')?{options:build.options}:{}),...(!allowedKinds||allowedKinds.has('add')?{installedCount:build.installedSha1.length,candidates:candidates.map(({id,folder,filename,size})=>({id,folder,filename,size}))}:{})}});
}
/** Small local models receive only a canonical, explicitly requested RAM target.
 * Match the whole request: no extra actions, relative deltas, negation, guesses or commands. */
export const RAM_MODEL_SYSTEM_PROMPT='Ты предлагаешь, но ничего не меняешь. Если запрос не про RAM, верни пустой actions. Только JSON.';
const RAM_WORD=String.raw`(?:озу|ram|оперативную память|оперативной памяти|оперативная память)`;
const RAM_AMOUNT=String.raw`([1-9][0-9]{0,5}) *(мб|mb|гб|gb)`;
const RAM_INTENTS:readonly {pattern:RegExp;direction:0|1|-1}[]=[
 {pattern:new RegExp(String.raw`^(?:пожалуйста,? )?(?:предложи )?(?:установи(?:ть)?|выдели(?:ть)?|поставь|поставить|задай|задать|измени(?:ть)?) (?:объ[её]м )?${RAM_WORD}(?: сборки)? (?:до |в размере |на )?${RAM_AMOUNT}[.!]?$`,'iu'),direction:0},
 {pattern:new RegExp(String.raw`^(?:пожалуйста,? )?(?:предложи )?(?:выдели(?:ть)?|установи(?:ть)?|поставь) ${RAM_AMOUNT} ${RAM_WORD}(?: сборки)?[.!]?$`,'iu'),direction:0},
 {pattern:new RegExp(String.raw`^(?:пожалуйста,? )?(?:предложи )?(?:увеличь|увеличить|подними|поднять) (?:объ[её]м )?${RAM_WORD}(?: сборки)? до ${RAM_AMOUNT}[.!]?$`,'iu'),direction:1},
 {pattern:new RegExp(String.raw`^(?:пожалуйста,? )?(?:предложи )?(?:уменьши(?:ть)?|снизь|снизить) (?:объ[её]м )?${RAM_WORD}(?: сборки)? до ${RAM_AMOUNT}[.!]?$`,'iu'),direction:-1},
 {pattern:new RegExp(String.raw`^(?:please,? )?(?:set|allocate|change) ram (?:to )?${RAM_AMOUNT}[.!]?$`,'iu'),direction:0},
 {pattern:new RegExp(String.raw`^(?:please,? )?allocate ${RAM_AMOUNT} ram[.!]?$`,'iu'),direction:0},
 {pattern:new RegExp(String.raw`^(?:please,? )?increase ram to ${RAM_AMOUNT}[.!]?$`,'iu'),direction:1},
 {pattern:new RegExp(String.raw`^(?:please,? )?(?:decrease|reduce) ram to ${RAM_AMOUNT}[.!]?$`,'iu'),direction:-1},
];
export function explicitRamTarget(userText:string,context:AssistantContext):number|null{
 const c=safeAssistantContext(context);
 if(!c||c.build.running||typeof userText!=='string'||userText.length>AI_MAX_PROMPT||Array.from(userText).some(ch=>{const n=ch.codePointAt(0)!;return n<32||(n>=127&&n<=159)||(n>=0x200b&&n<=0x200f)||(n>=0x202a&&n<=0x202e)||(n>=0x2060&&n<=0x206f);}))return null;
 const text=userText.trim().replace(/ +/g,' ');
 for(const {pattern,direction} of RAM_INTENTS){
  const m=text.match(pattern);if(!m)continue;
  const mb=Number(m[1])*(/^(?:гб|gb)$/i.test(m[2])?1024:1);
  if(!int(mb,1024,assistantRamLimit(c.hardware))||mb%256||mb===c.build.ramMb)return null;
  if((direction===1&&mb<c.build.ramMb)||(direction===-1&&mb>c.build.ramMb))return null;
  return mb;
 }
 return null;
}
export function compactRamPrompt(userText:string,context:AssistantContext):{targetMb:number;prompt:string}|null{
 const c=safeAssistantContext(context);if(!c)return null;
 const targetMb=explicitRamTarget(userText,c);if(targetMb===null)return null;
 return {targetMb,prompt:`RAM сборки ${c.build.ramMb} МБ, максимум ${assistantRamLimit(c.hardware)} МБ. Пользователь: выдели ${targetMb} МБ.`};
}
/** A model answer is evidence, not authority. The pre-existing strict parser still
 * validates the schema and hardware limits; only an exact requested RAM action passes. */
export function parseRequestedRamProposal(raw:string,context:AssistantContext,targetMb:number):AssistantProposal|null{
 const p=parseAssistantProposal(raw,context);
 return p?.actions.length===1&&p.actions[0].kind==='ram'&&p.actions[0].mb===targetMb?p:null;
}
/** A deterministic baseline works without a model; it does not guess mod compatibility. */
export function suggestPerformance(context:AssistantContext):AssistantProposal|null{
 const c=safeAssistantContext(context);if(!c||c.build.running)return null;
 const actions:AssistantAction[]=[];
 const limit=assistantRamLimit(c.hardware);
 const target=Math.min(limit,c.build.loader==='vanilla'?4096:6144);
 if(target>=1024&&(c.build.ramMb>limit||c.build.ramMb<Math.min(4096,target)))actions.push({kind:'ram',mb:target});
 const light=c.hardware.gpuTier==='integrated'||c.hardware.totalRamMb<8192||c.hardware.cpuThreads<6;
 const options:[AssistantOptionKey,number|string][]=light?[['renderDistance',8],['simulationDistance',5],['maxFps',60],['graphicsMode','fast'],['particles','decreased']]:[['renderDistance',12],['simulationDistance',8],['maxFps',120]];
 for(const [key,value] of options){const old=c.build.options[key];if(old!==undefined&&old!==value&&(typeof old==='number'&&typeof value==='number'?old>value:light&&typeof value==='string'))actions.push({kind:'option',key,value});}
 return actions.length?parseAssistantProposal(JSON.stringify({version:1,actions}),c):null;
}
export type AssistantBugKind='launch'|'download'|'login'|'performance'|'other';
/** Draft only; no logs or account details, no sending functionality. */
export function assistantBugDraft(kind:AssistantBugKind,appVersion:string,mcVersion:string):string{
 if(!['launch','download','login','performance','other'].includes(kind)||!VERSION.test(appVersion)||!VERSION.test(mcVersion))throw new Error('Invalid report context');
 const labels:Record<AssistantBugKind,string>={launch:'Запуск игры',download:'Загрузка',login:'Вход',performance:'Производительность',other:'Другое'};
 return `Проблема: ${labels[kind]}\nВерсия Timor Launcher: ${appVersion}\nMinecraft: ${mcVersion}\nОжидалось: [заполнить]\nЧто произошло: [заполнить]\nШаги для повторения: [заполнить]`;
}
