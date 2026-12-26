import path from 'node:path';
import fs from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {createReadStream} from 'node:fs';
import type {ChildProcessWithoutNullStreams} from 'node:child_process';
import {createServer,createConnection} from 'node:net';
import {CORE_ARCHIVES,WINDOWS_CORE_ENABLED,WINDOWS_CORE_RELATIVE_INSTALL} from './coreProvenance';
import {newProxyCredentials,type LocalProxyCredentials} from './proxyConfig';
import {VpnLifecycleLab,type SyntheticChild} from './controller';
import {VpnTerminalScope} from './terminalScope';
import type {VpnRuntimeStatus} from '../../shared/vpnLocalApi';
import type {VpnPlan} from '../../shared/vpnPlan';

// Both independent proof gates deliberately false. A build flag or environment variable cannot enable them.
export const WINDOWS_LOCAL_PROXY_PROVEN=false;
export const WINDOWS_SYSTEM_TUN_PROVEN=false;
export const nativeProxyEnabled=():boolean=>WINDOWS_CORE_ENABLED&&WINDOWS_LOCAL_PROXY_PROVEN&&process.platform==='win32';
const bad=()=>new Error('Локальный прокси VPN недоступен.');
const sleep=(ms:number)=>new Promise<void>(r=>setTimeout(r,ms));
async function bounded<T>(p:Promise<T>,ms:number):Promise<T>{let timer:ReturnType<typeof setTimeout>|undefined;try{return await Promise.race([p,new Promise<T>((_,reject)=>{timer=setTimeout(()=>reject(bad()),ms);})]);}finally{clearTimeout(timer);}}
/** Windows-native proof must validate trusted KnownFolder and protected ACL/reparse points,
 * and provide an owned Job Object with kill-on-close and process-tree exit verification.
 * No environment/path from renderer is accepted. No implemented Windows provider is registered yet. */
export interface WindowsProxyProof {
  verifyProtectedInstall(signal:AbortSignal):Promise<string>;
  spawnOwned(exe:string,dir:string,args:readonly ['check'|'run','-c','stdin'],signal:AbortSignal):ChildProcessWithoutNullStreams;
  confirmTreeExit(child:ChildProcessWithoutNullStreams):Promise<boolean>;
  gracefulStop(child:ChildProcessWithoutNullStreams):void;
  forceOwnedTree(child:ChildProcessWithoutNullStreams):void;
  releaseInstall():void;
}
/** Intentionally no proof provider. Node spawn alone cannot prove Job Object/ACL ownership.
 * Do not introduce a fallback process launcher. Only a separately validated native provider can supply one. */
async function sha(file:string,signal:AbortSignal):Promise<string>{const h=createHash('sha256');for await(const chunk of createReadStream(file,{signal}))h.update(chunk);signal.throwIfAborted();return h.digest('hex');}
async function verifyPinned(proof:WindowsProxyProof,signal:AbortSignal):Promise<{dir:string;exe:string}>{
  signal.throwIfAborted();
  const dir=await proof.verifyProtectedInstall(signal); // Native acquisition remains tracked until settlement.
  signal.throwIfAborted();
  if(!path.isAbsolute(dir)||!dir.toLowerCase().endsWith(WINDOWS_CORE_RELATIVE_INSTALL.toLowerCase()))throw bad();
  const canonical=await fs.realpath(dir);signal.throwIfAborted();if(canonical!==dir)throw bad();
  const pins=process.arch==='x64'?CORE_ARCHIVES.windowsX64:process.arch==='arm64'?CORE_ARCHIVES.windowsArm64:null;
  if(!pins)throw bad();
  const exe=path.join(dir,'sing-box.exe'),dll=path.join(dir,'libcronet.dll');
  const license=path.join(dir,'LICENSE');
  for(const [file,digest] of [[exe,pins.executableSha256],[dll,pins.librarySha256],[license,'bb3805862b583aee73ad6f7805ec634747a37257a637a3069857843f05ea589c']]){
    const st=await fs.lstat(file);signal.throwIfAborted();if(!st.isFile()||st.isSymbolicLink()||st.size>134217728||await sha(file,signal)!==digest)throw bad();signal.throwIfAborted();
  }
  signal.throwIfAborted();return {dir,exe};
}
async function reservePort(signal:AbortSignal):Promise<number>{
  const s=createServer();try{return await bounded(new Promise<number>((resolve,reject)=>{s.once('error',reject);s.listen({host:'127.0.0.1',port:0,exclusive:true,signal},()=>{const addr=s.address();if(typeof addr==='object'&&addr)resolve(addr.port);else reject(bad());});}),1000);}finally{await new Promise<void>(resolve=>s.close(()=>resolve()));}
}
function watchChild(c:ChildProcessWithoutNullStreams):Promise<number|null>{
  c.stdout.resume();c.stderr.resume(); // No raw output retained or logged.
  c.stdin.on('error',()=>undefined);
  return new Promise((resolve,reject)=>{c.once('error',()=>reject(bad()));c.once('exit',code=>resolve(code));});
}
/** Authenticate SOCKS5 only; no CONNECT or DNS query and no external traffic in readiness proof. */
async function probe(creds:LocalProxyCredentials):Promise<void>{
  const sock=createConnection({host:creds.host,port:creds.port});let phase=0,buf=Buffer.alloc(0);
  try{await bounded(new Promise<void>((resolve,reject)=>{
    sock.once('error',reject);sock.once('close',()=>reject(bad()));sock.once('connect',()=>sock.write(Buffer.from([5,1,2])));
    sock.on('data',data=>{buf=Buffer.concat([buf,data]);if(buf.length>2){reject(bad());return;}if(buf.length!==2)return;
      if(phase===0&&buf[0]===5&&buf[1]===2){phase=1;buf=Buffer.alloc(0);const u=Buffer.from(creds.username),p=Buffer.from(creds.password);sock.write(Buffer.concat([Buffer.from([1,u.length]),u,Buffer.from([p.length]),p]));}
      else if(phase===1&&buf[0]===1&&buf[1]===0){resolve();}else reject(bad());});
  }),700);}finally{sock.destroy();}
}
type Prepared={plan:VpnPlan;config:(credentials:LocalProxyCredentials)=>Promise<string>};
/** Dormant real adapter, only local mixed proxy with explicit stored-profile consent. No system route operations.
 * Native proof factory remains null until separate verified Windows implementation and review. */
export class DormantWindowsProxy {
  private plan:Prepared|null=null;
  private access:LocalProxyCredentials|null=null;
  private readonly lab:VpnLifecycleLab;
  constructor(private readonly proof:WindowsProxyProof|null=null){
    this.lab=new VpnLifecycleLab({start:()=>this.start()},7000);
  }
  status():VpnRuntimeStatus{const available=nativeProxyEnabled()&&this.proof!==null;const state=this.lab.status();return {available,state:!available?'unavailable':state==='disabled'?'idle':state==='active-test'?'local-listener':state};}
  async connect(plan:Prepared,consent:()=>Promise<boolean>):Promise<boolean>{
    if(!nativeProxyEnabled()||!this.proof||plan.plan.routing.mode!=='proxy'||!['disabled','idle'].includes(this.lab.status()))return false;
    this.plan=plan;this.lab.enableForTest();try{return await this.lab.connect(plan.plan,consent);}finally{this.plan=null;}
  }
  async stop():Promise<boolean>{const stopped=await this.lab.stop();this.access=null;this.plan=null;return stopped;}
  async revoke():Promise<boolean>{this.access=null;this.plan=null;return this.lab.revoke();}
  credentials():LocalProxyCredentials|null{return this.lab.status()==='active-test'&&this.access?{...this.access}:null;}
  private start():SyntheticChild{
    if(!nativeProxyEnabled()||!this.proof||!this.plan)throw bad();
    const proof=this.proof,prepared=this.plan,scope=new VpnTerminalScope();let child:ChildProcessWithoutNullStreams|null=null,checking:ChildProcessWithoutNullStreams|null=null;
    let complete!:()=>void,rejectExit!:()=>void;
    const exited=new Promise<void>((resolve,reject)=>{complete=resolve;rejectExit=()=>reject(bad());});
    const active=()=>scope.assertActive();
    const awaitExit=async(c:ChildProcessWithoutNullStreams,exit:Promise<number|null>)=>{const code=await exit;if(!await bounded(proof.confirmTreeExit(c),1500))throw bad();return code;};
    const ready=(async()=>{
      try{
        const install=await scope.run(signal=>verifyPinned(proof,signal),2000);active();
        const creds=newProxyCredentials(await scope.run(signal=>reservePort(signal),1500));active();const config=await scope.run(()=>prepared.config(creds),1500);active();
        checking=proof.spawnOwned(install.exe,install.dir,['check','-c','stdin'],scope.signal);const checkExit=awaitExit(checking,watchChild(checking));
        checking.stdin.end(config);if(await bounded(checkExit,3000)!==0)throw bad();checking=null;active();
        // Reverify fixed path/pins immediately before owned launch. No temp config file or CLI credentials.
        const again=await scope.run(signal=>verifyPinned(proof,signal),2000);active();if(again.exe!==install.exe)throw bad();
        child=proof.spawnOwned(install.exe,install.dir,['run','-c','stdin'],scope.signal);const processExit=awaitExit(child,watchChild(child));
        void processExit.then(()=>{this.access=null;complete();},rejectExit);child.stdin.end(config);
        const until=Date.now()+2500;let ok=false;while(Date.now()<until){active();if(child.exitCode!==null)throw bad();try{await probe(creds);ok=true;break;}catch{await sleep(100);}}
        active();if(!ok||child.exitCode!==null)throw bad();this.access=creds;
      }catch{scope.cancel();if(!checking&&!child){await scope.settle();complete();}else{try{if(checking)proof.forceOwnedTree(checking);if(child)proof.forceOwnedTree(child);}catch{/* exit remains unproven */}if(checking&&!child){try{if(await bounded(proof.confirmTreeExit(checking),1500))complete();else rejectExit();}catch{rejectExit();}}}throw bad();}
    })();
    return {ready,exited,stop(){scope.cancel();try{if(checking)proof.gracefulStop(checking);if(child)proof.gracefulStop(child);}catch{/* bounded stop escalates */}},kill(){scope.cancel();try{if(checking)proof.forceOwnedTree(checking);if(child)proof.forceOwnedTree(child);}catch{/* blocked */}},cleanup:()=>{this.access=null;if(scope.unsettled)throw bad();proof.releaseInstall();}};
  }
}
// Do not instantiate with a proof until real independent Windows QA passes.
export function makeDormantWindowsProxy():DormantWindowsProxy{return new DormantWindowsProxy(null);}
