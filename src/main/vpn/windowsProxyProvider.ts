import path from 'node:path';
import {spawn,type ChildProcessWithoutNullStreams} from 'node:child_process';
import {createHash,randomBytes} from 'node:crypto';
import {createReadStream} from 'node:fs';
import fs from 'node:fs/promises';
import type {WindowsProxyProof} from './windowsProxyRuntime';
import {nativeProxyEnabled} from './windowsProxyRuntime';

// Deliberately unset until independently built/reviewed native host is signed, packaged and pinned.
// This is not a user setting, environment value or downloaded manifest.
const NATIVE_HOST_PACKAGED_AND_PROVEN=false;
const HOST_SHA256:string|null=null;
const unavailable=()=>new Error('Нативный помощник VPN недоступен.');
/** Must be supplied by reviewed installed native bootstrap, not by JS env, renderer or user argument.
 * It verifies OS KnownFolder canonical path and protected ACL BEFORE the helper's first execution.
 * No bootstrap provider is registered in this source-only milestone. */
export type InstalledNativeHostLease={host:string;windows:string;parentCreation:string;release():boolean};
/** Acquisition promise MUST settle only when the real native acquisition settles. Never Promise.race
 * this contract or discard a late lease on abort. Native zero-argument export must be wrapped with an
 * abort check before invocation, and any returned lease handed back even if cancellation has occurred.
 * A synchronous native export has no bounded worker proof yet; keep this provider unregistered. */
export interface InstalledNativeHostTrust {resolveAndAttestProtectedHost(signal:AbortSignal):Promise<InstalledNativeHostLease>;}
type Ownership={nonce:string;mode:'check'|'run';exit:Promise<number|null>;};
export class InstalledWindowsProxyProvider implements WindowsProxyProof{
  private helper:string|null=null;
  private directory:string|null=null;
  private windows:string|null=null;
  private lease:InstalledNativeHostLease|null=null;
  private active=new Set<ChildProcessWithoutNullStreams>();
  private verifying=0;
  private children=new WeakMap<ChildProcessWithoutNullStreams,Ownership>();
  constructor(private readonly trust:InstalledNativeHostTrust){}
  private eligible():boolean{return nativeProxyEnabled()&&NATIVE_HOST_PACKAGED_AND_PROVEN&&HOST_SHA256!==null&&process.arch==='x64';}
  private start(args:readonly string[]):ChildProcessWithoutNullStreams{
    const helper=this.helper,dir=this.directory;
    if(!this.eligible()||!helper||!dir||!this.lease)throw unavailable();
    const mode=args[0];
    if(!(mode==='verify'&&args.length===1)&&!(['check','run','stop','force'].includes(mode)&&args.length===4&&/^[a-f0-9]{32}$/.test(args[1])&&args[2]===String(process.pid)&&args[3]===this.lease.parentCreation))throw unavailable();
    const sys=this.windows;if(!sys||!path.win32.isAbsolute(sys))throw unavailable();
    return spawn(helper,[...args],{cwd:dir,shell:false,windowsHide:true,stdio:['pipe','pipe','pipe'],env:{SystemRoot:sys,WINDIR:sys,PATH:path.join(sys,'System32')}});
  }
  private async hash(file:string,signal:AbortSignal):Promise<string>{const h=createHash('sha256');for await(const chunk of createReadStream(file,{signal}))h.update(chunk);signal.throwIfAborted();return h.digest('hex');}
  async verifyProtectedInstall(signal:AbortSignal):Promise<string>{
    if(!this.eligible()||this.verifying!==0||signal.aborted)throw unavailable();
    // Register the in-flight acquisition BEFORE awaiting native trust. releaseInstall cannot race it.
    this.verifying++;
    try{
      const attested=this.lease??await this.trust.resolveAndAttestProtectedHost(signal);
      this.lease=attested; // retain even a late acquisition until actual operation settlement and cleanup
      signal.throwIfAborted();
      const helper=attested.host;
      if(!/^[1-9][0-9]{0,19}$/.test(attested.parentCreation)||!path.win32.isAbsolute(attested.windows))throw unavailable();
      if(!path.win32.isAbsolute(helper)||path.basename(helper)!=='TimorVpnHost.exe'||!helper.toLowerCase().endsWith('\\timorvpncore\\1.14.11\\timorvpnhost.exe'))throw unavailable();
      const actual=await fs.realpath(helper);signal.throwIfAborted();if(actual.toLowerCase()!==helper.toLowerCase())throw unavailable();
      const info=await fs.lstat(helper);signal.throwIfAborted();if(!info.isFile()||info.isSymbolicLink()||info.size>16777216||await this.hash(helper,signal)!==HOST_SHA256)throw unavailable();
      signal.throwIfAborted();
      this.helper=helper;this.directory=path.dirname(helper);this.windows=attested.windows;
      // No await between terminal check and native verify spawn. A late attestation can never start it.
      signal.throwIfAborted();
      const child=this.start(['verify']);this.active.add(child);child.stdin.on('error',()=>undefined);child.stdin.end();child.stderr.resume();let output='';
      const code=await new Promise<number|null>((resolve,reject)=>{
        let failed=false;
        const abort=()=>{failed=true;try{child.kill();}catch{/* uncertain until close */}};
        const timer=setTimeout(abort,2000);
        const clean=()=>{clearTimeout(timer);signal.removeEventListener('abort',abort);};
        signal.addEventListener('abort',abort,{once:true});if(signal.aborted)abort();
        child.stdout.on('data',data=>{if(failed)return;output+=String(data);if(output.length>1024){output='';abort();}});
        child.once('error',()=>{failed=true;});
        // Never settle/release merely because kill or a timeout was requested. Actual child close is required.
        child.once('close',c=>{clean();this.active.delete(child);if(failed||signal.aborted)reject(unavailable());else resolve(c);});
      });
      signal.throwIfAborted();if(code!==0||output.toLowerCase()!==this.directory.toLowerCase())throw unavailable();return this.directory;
    }catch{throw unavailable();}
    finally{this.verifying--;}
  }
  spawnOwned(exe:string,dir:string,args:readonly ['check'|'run','-c','stdin'],signal:AbortSignal):ChildProcessWithoutNullStreams{
    if(signal.aborted||this.verifying!==0||!this.eligible()||dir!==this.directory||exe!==path.join(dir,'sing-box.exe')||!['check','run'].includes(args[0])||args[1]!=='-c'||args[2]!=='stdin')throw unavailable();
    if(!this.lease)throw unavailable();const nonce=randomBytes(16).toString('hex'),mode=args[0];signal.throwIfAborted();const child=this.start([mode,nonce,String(process.pid),this.lease.parentCreation]);
    this.active.add(child);
    const exit=new Promise<number|null>((resolve,reject)=>{child.once('error',()=>reject(unavailable()));child.once('exit',resolve);});void exit.catch(()=>undefined);
    this.children.set(child,{nonce,mode,exit});return child;
  }
  async confirmTreeExit(child:ChildProcessWithoutNullStreams):Promise<boolean>{
    const entry=this.children.get(child);if(!entry)return false;
    try{const code=await entry.exit;const proven=code===0||code===20||code===21;if(proven)this.active.delete(child);return proven;}catch{return false;}
    // Those fixed host codes occur only after a Job ActiveProcesses==0 proof and no session artifact creation.
    // Any helper crash, arbitrary exit code or signal result is unproven, not a clean stop.
  }
  private signal(child:ChildProcessWithoutNullStreams,kind:'stop'|'force'):void{
    const entry=this.children.get(child);if(!entry||!this.eligible()||child.exitCode!==null)return;
    if(!this.lease)return;const signal=this.start([kind,entry.nonce,String(process.pid),this.lease.parentCreation]);
    this.active.add(signal);signal.once('close',()=>this.active.delete(signal));
    signal.stdin.on('error',()=>undefined);signal.stdin.end();signal.stdout.resume();signal.stderr.resume();
    const timer=setTimeout(()=>{signal.kill();if(kind==='force'&&child.exitCode===null)child.kill();},1000);
    const failed=()=>{clearTimeout(timer);if(kind==='force'&&child.exitCode===null)child.kill();};
    signal.once('error',failed);signal.once('exit',code=>{clearTimeout(timer);if(code!==0)failed();});
    // Forced helper termination closes the private Job (kill-on-close), but produces no proof code.
    // Runtime reports blocked if that happens. Never report a proven stop from a signal alone.
  }
  gracefulStop(child:ChildProcessWithoutNullStreams):void{this.signal(child,'stop');}
  forceOwnedTree(child:ChildProcessWithoutNullStreams):void{this.signal(child,'force');}
  releaseInstall():void{
    // Any unproved host exit or outstanding verification/control subprocess keeps native handles retained.
    if(this.verifying!==0||this.active.size)throw unavailable();
    if(this.lease&&!this.lease.release())throw unavailable();
    this.lease=null;this.helper=null;this.directory=null;this.windows=null;
  }
}
// Deliberately not connected to makeDormantWindowsProxy(): native host digest, trusted bootstrap and proof gates absent.
