/** Pinned official Qwen publisher metadata; no ambient catalogue/network discovery. */
export const MODEL_REPO = 'Qwen/Qwen2.5-0.5B-Instruct-GGUF';
export const MODEL_REVISION = '9217f5db79a29953eb74d5343926648285ec7e67';
export const MODEL_LICENSE = 'Apache-2.0';
/** Manual local runtime: separately limited to packaged Windows x64, explicit
 * selected pinned Q3, read-only source. Other capabilities remain disabled. */
export const LOCAL_MODEL_RUNTIME_RELEASE_READY:boolean=true;
/** Manual read-only model access is separately proven; never activates native
 * deletion or managed network/model-cache operations. */
export const LOCAL_ASSISTANT_MANUAL_READONLY_READY:boolean=true;
export const LOCAL_ASSISTANT_NATIVE_CLEANUP_READY:boolean=false;
export const LOCAL_RAM_MUTATION_RELEASE_READY:boolean=false;
/** Managed downloads have a separate ownership/cleanup boundary. Manual pinned
 * Q3 selection does not authorize downloading, resuming or deleting cache files. */
export const LOCAL_ASSISTANT_MANAGED_DOWNLOAD_READY:boolean=false;
/** Only the reviewed packaged Windows x64 runtime can expose the local helper. */
export const supportsLocalAssistant=(platform:string,arch:string,packaged:boolean):boolean=>platform==='win32'&&arch==='x64'&&packaged===true;
export const MODEL_CAP = 700*1024*1024;
export const MODEL_CATALOG = [
 {id:'qwen-q3',label:'Qwen 2.5 0.5B · Q3_K_M',file:'qwen2.5-0.5b-instruct-q3_k_m.gguf',size:432041824,sha256:'590d2479d401db206fe12a4562294d2de6211e06338a6e34fbad64b32f1469d0',tier:'light'},
 {id:'qwen-q4',label:'Qwen 2.5 0.5B · Q4_K_M',file:'qwen2.5-0.5b-instruct-q4_k_m.gguf',size:491400032,sha256:'74a4da8c9fdbcd15bd1f6d01d621410d31c6fc00986f5eb687824e7b93d7a9db',tier:'balanced'},
 {id:'qwen-q6',label:'Qwen 2.5 0.5B · Q6_K',file:'qwen2.5-0.5b-instruct-q6_k.gguf',size:650379104,sha256:'2f82233630c349ccf6b8daccf48f9a7865713d9f08a2eadfa456cebe9b97c7f5',tier:'larger'},
] as const;
export type CuratedModel=(typeof MODEL_CATALOG)[number];
export type CuratedModelId=CuratedModel['id'];
export type ModelTier=CuratedModel['tier']|'rules';
export interface ModelBudget {totalBytes:number;freeBytes:number;freeDiskBytes:number;threads:number}
/** Coarse read-only snapshot of resources used for the last local check. */
export interface CalibrationDeviceSnapshot {totalRamMiB:number;freeRamMiB:number;freeDiskMiB:number;cpuThreads:number}
export interface CalibrationResult {tier:ModelTier;recommended:CuratedModelId|null;eligible:CuratedModelId[];reason:string;device:CalibrationDeviceSnapshot|null}
const GiB=1024**3;
function deviceSnapshot(b:ModelBudget):CalibrationDeviceSnapshot|null{
 if(![b.totalBytes,b.freeBytes,b.freeDiskBytes,b.threads].every(Number.isFinite)||b.totalBytes<=0||b.freeBytes<0||b.freeBytes>b.totalBytes||b.freeDiskBytes<0||!Number.isInteger(b.threads)||b.threads<1)return null;
 const mib=1024**2;
 return {totalRamMiB:Math.floor(b.totalBytes/mib),freeRamMiB:Math.floor(b.freeBytes/mib),freeDiskMiB:Math.floor(b.freeDiskBytes/mib),cpuThreads:b.threads};
}
export const modelUrl=(m:CuratedModel)=>`https://huggingface.co/${MODEL_REPO}/resolve/${MODEL_REVISION}/${m.file}`;
export const findCuratedModel=(id:unknown):CuratedModel|undefined=>MODEL_CATALOG.find(x=>x.id===id);
/** Only the official Q3 variant is catalog-eligible. Product model readiness is a separate hard-off gate. */
export const isManagedModelReady=(id:unknown):boolean=>id==='qwen-q3';
/** Includes the downloaded weights, temporary verified copy, and a 1 GiB disk reserve. */
export function allowsModel(b:ModelBudget,m:{size:number}):boolean{
 return [b.totalBytes,b.freeBytes,b.freeDiskBytes,b.threads,m.size].every(x=>Number.isFinite(x)&&x>0)&&m.size<=MODEL_CAP&&b.totalBytes>=4*GiB&&b.freeBytes>=Math.max(3*GiB,4*m.size)&&b.freeDiskBytes>=2*m.size+GiB&&b.threads>=2;
}
/** Synthetic timing is a coarse local resource hint, not a token/sec or quality benchmark. */
export function selectModel(b:ModelBudget,elapsedMs:number):CalibrationResult{
 const device=deviceSnapshot(b);
 const eligible=MODEL_CATALOG.filter(m=>isManagedModelReady(m.id)&&allowsModel(b,m)).map(m=>m.id);
 if(!Number.isFinite(elapsedMs)||elapsedMs<0||elapsedMs>250||!eligible.length)return {tier:'rules',recommended:null,eligible,reason:'Сейчас лучше использовать быстрые встроенные правила без модели.',device};
 // Keep hardware recommendations within the exact approved catalog candidate.
 const queue:CuratedModelId[]=['qwen-q3'];
 const id=queue.find(x=>eligible.includes(x));const selected=findCuratedModel(id);
 return selected?{tier:selected.tier,recommended:selected.id,eligible,reason:'Подбор учитывает свободную память, диск и короткую синтетическую проверку CPU. Это не оценка качества ответов.',device}:{tier:'rules',recommended:null,eligible,reason:'Недостаточно ресурсов для рекомендованного варианта.',device};
}
export interface SetupProgress{phase:'calibrating'|'downloading'|'verifying';received?:number;total?:number}
