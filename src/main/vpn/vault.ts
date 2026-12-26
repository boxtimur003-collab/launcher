import fs from 'node:fs/promises';
import path from 'node:path';
import {randomBytes} from 'node:crypto';
import {generateLocalProxyConfig,type LocalProxyCredentials} from './proxyConfig';
import {generateOfflineCoreConfig} from './coreConfig';
import type {VpnProfileCheck} from '../../shared/vpnLocalApi';
import {inspectVpnLink} from '../../shared/vpnPreview';
import {DEFAULT_ROUTING, exactObject, validProfileMeta, validateRouting, type VpnProfileMeta, type VpnRouting,type VpnPlan} from '../../shared/vpnPlan';

// The Windows adapter must protect the entire document with DPAPI. No plaintext fallback.
export interface ProtectedCipher {
  available():Promise<boolean>;
  seal(text:string):Promise<Buffer>;
  unseal(bytes:Buffer):Promise<string>;
}
type StoredProfile=VpnProfileMeta & {link:string};
type Stored={version:1; profiles:StoredProfile[];routing:VpnRouting};
const LIMIT=256*1024;
const MAX_PROFILES=12;
const unavailable=()=>new Error('Защищённое хранилище VPN недоступно.');
const invalid=()=>new Error('Данные VPN не прошли проверку.');
const metadata=(p:StoredProfile):VpnProfileMeta=>({id:p.id,protocol:p.protocol});
const initial=():Stored=>({version:1,profiles:[],routing:{...DEFAULT_ROUTING,rules:[]}});
function parse(text:string):Stored{
  if(text.length>LIMIT)throw invalid();
  const raw:unknown=JSON.parse(text);
  if(!exactObject(raw,['version','profiles','routing'])||raw.version!==1||!Array.isArray(raw.profiles)||raw.profiles.length>MAX_PROFILES)throw invalid();
  const routing=validateRouting(raw.routing);
  if(!routing)throw invalid();
  const profiles:StoredProfile[]=[],ids=new Set<string>();
  for(const p of raw.profiles){
    if(!exactObject(p,['id','protocol','link'])||typeof p.link!=='string'||!validProfileMeta({id:p.id,protocol:p.protocol}))throw invalid();
    const inspected=inspectVpnLink(p.link);
    if(!inspected.ok||inspected.protocol!==p.protocol||typeof p.id!=='string'||ids.has(p.id))throw invalid();
    ids.add(p.id);profiles.push({id:p.id,protocol:inspected.protocol,link:p.link});
  }
  return {version:1,profiles,routing};
}

/** Main-process only. Never return the raw URI, and never write it to logs, IPC, or settings. */
export class ProtectedVpnVault{
  private readonly file:string;
  private tail:Promise<unknown>=Promise.resolve();
  constructor(userDataDirectory:string,private readonly cipher:ProtectedCipher){
    // directory comes from Electron app.getPath('userData'), never renderer input.
    this.file=path.join(userDataDirectory,'vpn-profiles.dpapi');
  }
  private queue<T>(task:()=>Promise<T>):Promise<T>{
    const next=this.tail.then(task,task);this.tail=next.catch(()=>undefined);return next;
  }
  private async check():Promise<void>{try{if(!await this.cipher.available())throw unavailable();}catch{throw unavailable();}}
  private async read():Promise<Stored>{
    await this.check();
    try{
      const stat=await fs.lstat(this.file).catch(e=>{if((e as NodeJS.ErrnoException).code==='ENOENT')return null;throw e;});
      if(!stat)return initial();
      if(!stat.isFile()||stat.isSymbolicLink()||stat.size<1||stat.size>LIMIT)throw invalid();
      const handle=await fs.open(this.file,'r');
      try{
        const opened=await handle.stat();
        if(!opened.isFile()||opened.size<1||opened.size>LIMIT||opened.ino!==stat.ino||opened.dev!==stat.dev)throw invalid();
        // Keep the allocation bounded even if an external editor grows the file.
        const ciphertext=Buffer.alloc(LIMIT+1);
        let offset=0;
        while(offset<ciphertext.length){const part=await handle.read(ciphertext,offset,ciphertext.length-offset,null);if(!part.bytesRead)break;offset+=part.bytesRead;}
        if(offset<1||offset>LIMIT)throw invalid();
        return parse(await this.cipher.unseal(ciphertext.subarray(0,offset)));
      }finally{await handle.close();}
    }catch{throw unavailable();}
  }
  private async write(next:Stored,allowed=()=>true):Promise<void>{
    await this.check();
    if(!allowed())throw unavailable();
    const temporary=this.file+'.'+randomBytes(8).toString('hex')+'.tmp';
    try{
      const text=JSON.stringify(next);
      if(text.length>LIMIT)throw invalid();
      const bytes=await this.cipher.seal(text);
      if(!Buffer.isBuffer(bytes)||bytes.length<1||bytes.length>LIMIT)throw invalid();
      const handle=await fs.open(temporary,'wx',0o600);
      try{await handle.writeFile(bytes);await handle.sync();}finally{await handle.close();}
      if(!allowed())throw unavailable();
      await fs.rename(temporary,this.file);
    }catch{throw unavailable();}
    finally{await fs.unlink(temporary).catch(()=>undefined);}
  }
  /** Explicit operation labels only. Consent is a responsibility of future main-process UI. */
  list():Promise<VpnProfileMeta[]>{return this.queue(async()=> (await this.read()).profiles.map(metadata));}
  add(raw:unknown,allowed=()=>true):Promise<VpnProfileMeta>{
    return this.queue(async()=>{
      if(typeof raw!=='string')throw invalid();
      const parsed=inspectVpnLink(raw);if(!parsed.ok)throw invalid();
      if(parsed.protocol!=='Подписка')try{generateOfflineCoreConfig(raw,DEFAULT_ROUTING);}catch{throw invalid();}
      const record=await this.read();
      if(record.profiles.length>=MAX_PROFILES||record.profiles.some(p=>p.link===raw))throw invalid();
      const item:StoredProfile={id:randomBytes(16).toString('hex'),protocol:parsed.protocol,link:raw};
      record.profiles.push(item);await this.write(record,allowed);return metadata(item);
    });
  }
  remove(id:unknown,allowed=()=>true):Promise<void>{
    return this.queue(async()=>{
      if(typeof id!=='string'||!/^[a-f0-9]{32}$/.test(id))throw invalid();
      const record=await this.read();const next=record.profiles.filter(p=>p.id!==id);
      if(next.length===record.profiles.length)return;
      record.profiles=next;await this.write(record,allowed);
    });
  }
  /** Local profile/routing compatibility check. Config is generated only in memory and never returned. */
  checkProfile(id:string,allowed=()=>true):Promise<VpnProfileCheck>{
    return this.queue(async()=>{
      if(!/^[a-f0-9]{32}$/.test(id)||!allowed())throw invalid();
      const record=await this.read(),profile=record.profiles.find(p=>p.id===id);
      if(!profile||!allowed())throw invalid();
      if(profile.protocol==='Подписка')return {status:'subscription-unavailable'};
      try{generateOfflineCoreConfig(profile.link,record.routing);}catch{throw invalid();}
      if(!allowed())throw unavailable();
      return {status:'validated-offline'};
    });
  }
  /** Main-only closure; no renderer access to upstream URI or generated config. */
  prepareProxy(id:string,allowed=()=>true):Promise<{plan:VpnPlan;config:(credentials:LocalProxyCredentials)=>Promise<string>}>{
    return this.queue(async()=>{
      if(!allowed()||!/^[a-f0-9]{32}$/.test(id))throw invalid();
      const record=await this.read(),profile=record.profiles.find(p=>p.id===id);
      if(!allowed()||!profile||profile.protocol==='Подписка'||record.routing.mode!=='proxy')throw invalid();
      const plan={profile:metadata(profile),routing:record.routing};
      return {plan,config:async credentials=>{if(!allowed())throw unavailable();return generateLocalProxyConfig(profile.link,record.routing,credentials);}};
    });
  }
  routing():Promise<VpnRouting>{return this.queue(async()=> (await this.read()).routing);}
  setRouting(raw:unknown,allowed=()=>true):Promise<VpnRouting>{
    return this.queue(async()=>{const routing=validateRouting(raw);if(!routing)throw invalid();const record=await this.read();record.routing=routing;await this.write(record,allowed);return routing;});
  }
  /** Explicit local erase remains possible if the OS vault is locked. No secure-erase promise. */
  eraseAll(allowed=()=>true):Promise<void>{
    return this.queue(async()=>{
      try{const stat=await fs.lstat(this.file).catch(e=>{if((e as NodeJS.ErrnoException).code==='ENOENT')return null;throw e;});
        if(!allowed())throw unavailable();
        if(stat){
          if(!stat.isFile()||stat.isSymbolicLink())throw invalid();
          await fs.unlink(this.file);
        }
        // Interrupted atomic writes can leave encrypted temporary files. Remove only our exact names.
        for(const entry of await fs.readdir(path.dirname(this.file),{withFileTypes:true})){
          if(!allowed())throw unavailable();
          if(/^vpn-profiles\.dpapi\.[a-f0-9]{16}\.tmp$/.test(entry.name)&&entry.isFile()&&!entry.isSymbolicLink())
            await fs.unlink(path.join(path.dirname(this.file),entry.name));
        }
      }catch{throw unavailable();}
    });
  }
}
