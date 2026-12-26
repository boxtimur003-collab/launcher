/** Experimental main-process assistant primitives; no production IPC, no installed model/runtime. */
import { createHash,randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import { constants } from 'node:fs';
import { assistantPrompt,compactRamPrompt,parseRequestedRamProposal,parseAssistantProposal,safeAssistantContext,suggestPerformance,
  type AssistantAction,type AssistantContext,type AssistantProposal } from '../shared/buildAssistant';

// Build/provider identities must still match. Free RAM/disk fluctuate; recheck current
// limits rather than invalidate a preview solely because the OS allocated memory.
const fingerprint=(ctx:AssistantContext)=>createHash('sha256').update(JSON.stringify({
 build:ctx.build,candidates:ctx.candidates,hardware:{totalRamMb:ctx.hardware.totalRamMb,cpuThreads:ctx.hardware.cpuThreads,gpuTier:ctx.hardware.gpuTier},
})).digest('hex');
const cancelled=()=>new Error('Assistant stopped');
/** Implemented by a supervised LOCAL model process only. stop must synchronously terminate the worker. */
export interface LocalPlannerRunner {
  generate(prompt:string,signal:AbortSignal):Promise<string>;
  stop():void;
}
interface Active { id:string;controller:AbortController;runner?:LocalPlannerRunner;timer:ReturnType<typeof setTimeout> }
interface Offered { token:string;contextHash:string;plan:AssistantProposal;expiresAt:number }
export interface AssistantPreview { token:string;plan:AssistantProposal;expiresAt:number }
/** Native host must invoke visibility(false) on BrowserWindow hide/minimize-to-tray/close. */
export class BuildAssistantSession {
 private visible=false;
 private closed=false;
 private active:Active|null=null;
 private applying=false;
 private offer:Offered|null=null;
 constructor(private readonly desktopPackagedWindows:boolean,private readonly allowedKinds?:ReadonlySet<AssistantAction["kind"]>){}
 visibility(visible:boolean):void{
  this.visible=visible&&!this.closed&&this.desktopPackagedWindows;
  if(!this.visible)this.stop();
 }
 shutdown():void{this.closed=true;this.visible=false;this.stop();}
 stop():void{
  this.offer=null;
  const job=this.active;this.active=null;
  if(job){clearTimeout(job.timer);job.controller.abort();job.runner?.stop();}
 }
 private start(runner?:LocalPlannerRunner):Active{
  if(!this.visible||this.closed||!this.desktopPackagedWindows||this.active||this.applying)throw new Error('Assistant hidden, closed, unsupported or busy');
  this.offer=null;
  const id=randomUUID(),controller=new AbortController();
  const timer=setTimeout(()=>{if(this.active?.id===id)this.stop();},60_000);timer.unref?.();
  const job={id,controller,runner,timer};this.active=job;return job;
 }
 private finish(job:Active):void{clearTimeout(job.timer);if(this.active?.id===job.id)this.active=null;}
 private assertLive(job:Active):void{if(job.controller.signal.aborted||!this.visible||this.active?.id!==job.id)throw cancelled();}
 private publish(ctx:AssistantContext,p:AssistantProposal):AssistantPreview{
  const offer={token:randomUUID(),contextHash:fingerprint(ctx),plan:structuredClone(p),expiresAt:Date.now()+5*60_000};
  this.offer=offer;return {token:offer.token,plan:structuredClone(offer.plan),expiresAt:offer.expiresAt};
 }
 /** Only a native validated repair target may be staged; no model-provided action enters here. */
 ramRepair(context:AssistantContext,mb:number):AssistantPreview|null{
  const ctx=safeAssistantContext(context);if(!ctx||ctx.build.running||!this.visible||this.active||this.applying||this.closed)return null;
  this.offer=null;const plan=parseAssistantProposal(JSON.stringify({version:1,actions:[{kind:'ram',mb}]}),ctx);
  return plan&&(!this.allowedKinds||this.allowedKinds.has('ram'))?this.publish(ctx,plan):null;
 }
 /** Deterministic performance baseline works without downloading any model. */
 deterministic(context:AssistantContext):AssistantPreview|null{
  const ctx=safeAssistantContext(context);if(!ctx)throw new Error('Invalid trusted context');
  if(!this.visible||this.active||this.applying||this.closed)throw new Error('Assistant unavailable');
  this.offer=null;
  const plan=suggestPerformance(ctx);
  return plan&&(!this.allowedKinds||plan.actions.every(x=>this.allowedKinds?.has(x.kind)))?this.publish(ctx,plan):null;
 }
 async propose(text:string,context:AssistantContext,runner:LocalPlannerRunner):Promise<AssistantPreview|null>{
  const ctx=safeAssistantContext(context);if(!ctx||ctx.build.running)throw new Error('Invalid or running build');
  const ramOnly=this.allowedKinds?.size===1&&this.allowedKinds.has('ram');
  const request=ramOnly?compactRamPrompt(text,ctx):null;
  // Starting clears any previous offer, even when the new request is not a valid explicit RAM target.
  const job=this.start(runner);
  let onAbort:()=>void=()=>undefined;
  const aborted=new Promise<never>((_,reject)=>{onAbort=()=>reject(cancelled());job.controller.signal.addEventListener('abort',onAbort,{once:true});});
  try{
   if(ramOnly&&!request)return null; // No model inference and no substitute advice.
   const prompt=request?.prompt??assistantPrompt(text,ctx,this.allowedKinds);
   const output=await Promise.race([runner.generate(prompt,job.controller.signal),aborted]);
   this.assertLive(job);
   const p=request?parseRequestedRamProposal(output,ctx,request.targetMb):parseAssistantProposal(output,ctx);
   return p&&(!this.allowedKinds||p.actions.every(x=>this.allowedKinds?.has(x.kind)))?this.publish(ctx,p):null;
  }finally{job.controller.signal.removeEventListener('abort',onAbort);this.finish(job);}
 }
 /** This confirmation MUST come from explicit native preview approval, never the model itself. */
 async apply<Snapshot>(token:string,adapter:AssistantTransactionAdapter<Snapshot>):Promise<void>{
  const offer=this.offer;this.offer=null; // one use even if rejected
  if(!offer||offer.token!==token||offer.expiresAt<Date.now())throw new Error('Missing or expired confirmation');
  const job=this.start();this.applying=true;
  let snapshot:Snapshot|undefined,haveSnapshot=false;
  try{
   const pre=safeAssistantContext(await adapter.context());
   this.assertLive(job);
   if(!pre||fingerprint(pre)!==offer.contextHash||!parseAssistantProposal(JSON.stringify(offer.plan),pre))throw new Error('Build changed; generate a new preview');
   // The adapter must independently re-resolve exact Modrinth metadata, SHA1/SHA512 and dependencies.
   for(const action of offer.plan.actions){await adapter.revalidate(action,pre,job.controller.signal);this.assertLive(job);}
   snapshot=await adapter.snapshot(pre,offer.plan);
   haveSnapshot=true;this.assertLive(job);
   for(const action of offer.plan.actions){
    // Native implementation checks no game running and never overwrites existing mods.
    await adapter.apply(action,pre,job.controller.signal);
    this.assertLive(job);
   }
   await adapter.commit(snapshot,job.controller.signal);this.assertLive(job);
  }catch(e){if(haveSnapshot)await adapter.rollback(snapshot as Snapshot);throw e;}
  finally{this.applying=false;this.finish(job);}
 }
}
/** Adapter contract: durable native journal before first mutation; rollback only own changes.
 * Revalidation, staging, timeout/cancellation and lock on selected instance are mandatory.
 * No concrete privileged filesystem/network actions or IPC exposed by this patch.
 */
export interface AssistantTransactionAdapter<Snapshot>{
 context():Promise<AssistantContext>;
 revalidate(action:AssistantAction,context:AssistantContext,signal:AbortSignal):Promise<void>;
 snapshot(context:AssistantContext,plan:AssistantProposal):Promise<Snapshot>;
 apply(action:AssistantAction,context:AssistantContext,signal:AbortSignal):Promise<void>;
 commit(snapshot:Snapshot,signal:AbortSignal):Promise<void>;
 rollback(snapshot:Snapshot):Promise<void>;
}
/** Model descriptors must be compiled-in, reviewed and immutable. No model is currently pinned. */
export interface PinnedGguf { id:string;filename:string;size:number;sha512:string }
export const APPROVED_ASSISTANT_MODELS:readonly PinnedGguf[]=Object.freeze([]);
/** Check a candidate GGUF against trusted pinned metadata; do not execute or open model content. */
export async function verifyPinnedGguf(file:string,descriptor:PinnedGguf,signal?:AbortSignal):Promise<void>{
 if(!/^[A-Za-z0-9_-]{1,80}$/.test(descriptor.id)||!/^[-A-Za-z0-9_.]{1,100}\.gguf$/.test(descriptor.filename)||
  !Number.isSafeInteger(descriptor.size)||descriptor.size<8||descriptor.size>8*1024**3||!/^[a-f0-9]{128}$/.test(descriptor.sha512))throw new Error('Invalid pinned model metadata');
 return verifySelectedGguf(file,descriptor.size,descriptor.sha512,signal);
}
/** Explicit user-selected trusted digest; SHA-256 is commonly published by GGUF repositories. */
export async function verifySelectedGguf(file:string,size:number,expected:string,signal?:AbortSignal):Promise<void>{
 if(!Number.isSafeInteger(size)||size<8||size>8*1024**3||!/^([a-f0-9]{64}|[a-f0-9]{128})$/.test(expected))throw new Error('Некорректные данные модели.');
 if(signal?.aborted)throw cancelled();
 const before=await fs.lstat(file,{bigint:true});
 if(!before.isFile()||before.isSymbolicLink()||before.size!==BigInt(size)||before.nlink!==1n)throw new Error('Нужен обычный файл модели.');
 const same=(a:typeof before,b:typeof before)=>a.isFile()&&b.isFile()&&a.nlink===1n&&b.nlink===1n&&a.dev===b.dev&&a.ino===b.ino&&a.size===b.size&&a.mtimeNs===b.mtimeNs&&a.ctimeNs===b.ctimeNs;
 const fh=await fs.open(file,constants.O_RDONLY|(constants.O_NOFOLLOW??0));
 try{
  const stat=await fh.stat({bigint:true});if(!same(stat,before))throw new Error('Файл модели изменился.');
  const buf=Buffer.alloc(1024*1024),hash=createHash(expected.length===64?'sha256':'sha512');
  let offset=0;
  while(offset<size){
   if(signal?.aborted)throw cancelled();
   const n=Math.min(buf.length,size-offset);let read=0;
   while(read<n){if(signal?.aborted)throw cancelled();const {bytesRead}=await fh.read(buf,read,n-read,offset+read);if(!bytesRead)throw Error('Файл модели изменился.');read+=bytesRead;}
   if(!offset&&buf.subarray(0,4).toString('ascii')!=='GGUF')throw new Error('Файл не является GGUF.');
   hash.update(buf.subarray(0,read));offset+=read;
  }
  if(hash.digest('hex')!==expected)throw new Error('Контрольная сумма модели не совпадает.');
  if(!same(stat,await fh.stat({bigint:true}))||!same(stat,await fs.lstat(file,{bigint:true})))throw new Error('Файл модели изменился.');
  if(signal?.aborted)throw cancelled();
 }finally{await fh.close();}
}
