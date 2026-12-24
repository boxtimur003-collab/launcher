/** Experimental private build-transfer protocol primitives. Not wired to production IPC/UI. */
import { BUILD_FOLDERS, isBuildFilename, parseBuildManifest, type BuildFolder, type BuildManifest } from './buildManifest';

export const LOCAL_TRANSFER_MAX_FILES = 100;
export const LOCAL_TRANSFER_MAX_FILE_BYTES = 1024 ** 3;
export const LOCAL_TRANSFER_MAX_BYTES = 4 * 1024 ** 3;
export const LOCAL_TRANSFER_CHUNK = 64 * 1024;
export const LOCAL_TRANSFER_MAX_AGE = 30 * 60_000;
export const LOCAL_TRANSFER_IDLE = 30_000;
export const LOCAL_TRANSFER_MAX_OFFER_JSON = 220_000;
export const LOCAL_TRANSFER_HIGH_WATER = 512 * 1024;
const UID = /^[A-Za-z0-9_-]{1,128}$/;
const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const HASH = /^[a-f0-9]{128}$/;
export interface LocalArtifact {
  folder: BuildFolder;
  filename: string;
  size: number;
  sha512: string;
  /** Sender has specifically attested that redistribution to this recipient is permitted. */
  authorized: true;
}
export interface LocalBuildPreview { manifest:BuildManifest;files:{folder:BuildFolder;filename:string;size:number}[] }
export interface LocalTransferExpectation {id:string;from:string;to:string;bytes:number;fingerprint:string}
export interface LocalSendApproval {instanceId:string;from:string;to:string;recipientName:string;preview:LocalBuildPreview;approved:string[]}
export interface LocalBuildOffer {
  version: 1;
  id: string;
  from: string;
  to: string;
  issuedAt: number;
  manifest: BuildManifest;
  files: LocalArtifact[];
}
const obj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const exact = (x: Record<string, unknown>, keys: string[]) => Object.keys(x).length === keys.length && keys.every(k => Object.hasOwn(x,k));
export const localKey = (folder: string, filename: string) => `${folder}/${filename}`.normalize('NFC').toLowerCase();
export function allowedLocalArtifact(folder: unknown, filename: unknown): filename is string {
  return typeof folder === 'string' && BUILD_FOLDERS.includes(folder as BuildFolder) && isBuildFilename(filename,folder as BuildFolder)
    && !(folder === 'mods' && /^timor-(?:call|fabric-api)-/i.test(filename));
}
export function localTransferBytes(offer: LocalBuildOffer): number {
  return offer.files.reduce((n,f)=>n+f.size,0);
}
export function parseLocalBuildOffer(raw: unknown, now = Date.now()): LocalBuildOffer | null {
  if (!obj(raw) || !exact(raw,['version','id','from','to','issuedAt','manifest','files']) || raw.version!==1
    || typeof raw.id!=='string' || !UUID.test(raw.id) || typeof raw.from!=='string' || !UID.test(raw.from)
    || typeof raw.to!=='string' || !UID.test(raw.to) || raw.from===raw.to
    || typeof raw.issuedAt!=='number' || !Number.isSafeInteger(raw.issuedAt)
    || raw.issuedAt > now+15_000 || raw.issuedAt < now-LOCAL_TRANSFER_MAX_AGE
    || !Array.isArray(raw.files) || raw.files.length<1 || raw.files.length>LOCAL_TRANSFER_MAX_FILES) return null;
  const manifest=parseBuildManifest(raw.manifest);
  if(!manifest || manifest.unavailable.length!==raw.files.length) return null;
  const required=new Set(manifest.unavailable.map(p=>p.normalize('NFC').toLowerCase()));
  if(required.size!==raw.files.length) return null;
  const used=new Set(manifest.files.map(f=>localKey(f.folder,f.filename)));
  const files:LocalArtifact[]=[];
  let bytes=0;
  for(const f of raw.files){
    if(!obj(f)||!exact(f,['folder','filename','size','sha512','authorized'])||
       !allowedLocalArtifact(f.folder,f.filename)||f.authorized!==true||
       typeof f.size!=='number'||!Number.isSafeInteger(f.size)||f.size<4||f.size>LOCAL_TRANSFER_MAX_FILE_BYTES||
       typeof f.sha512!=='string'||!HASH.test(f.sha512))return null;
    const key=localKey(f.folder as string,f.filename);
    if(!required.delete(key)||used.has(key))return null;
    used.add(key);bytes+=f.size;if(bytes>LOCAL_TRANSFER_MAX_BYTES)return null;
    files.push({folder:f.folder as BuildFolder,filename:f.filename,size:f.size,sha512:f.sha512,authorized:true});
  }
  return required.size?null:{version:1,id:raw.id,from:raw.from,to:raw.to,issuedAt:raw.issuedAt,manifest,files};
}
/** Bound an untrusted offer before JSON parsing; nested metadata cannot be unlimited. */
export function parseLocalBuildOfferJson(raw:string,now=Date.now()):LocalBuildOffer|null{
  if(typeof raw!=='string'||raw.length>LOCAL_TRANSFER_MAX_OFFER_JSON)return null;
  try{return parseLocalBuildOffer(JSON.parse(raw),now);}catch{return null;}
}
/** A sequence of binary frames, no archive re-compression or base64. */
export function encodeLocalFrame(index:number, offset:number, payload:Uint8Array):Uint8Array {
  if(!Number.isInteger(index)||index<0||index>=LOCAL_TRANSFER_MAX_FILES||!Number.isSafeInteger(offset)||offset<0
    ||offset>LOCAL_TRANSFER_MAX_FILE_BYTES||payload.byteLength<1||payload.byteLength>LOCAL_TRANSFER_CHUNK)throw new Error('Invalid transfer frame');
  const bytes=new Uint8Array(7+payload.byteLength), h=new DataView(bytes.buffer);
  h.setUint8(0,1);h.setUint16(1,index);h.setUint32(3,offset);
  bytes.set(payload,7);return bytes;
}
export function decodeLocalFrame(bytes:Uint8Array):{index:number;offset:number;payload:Uint8Array} {
  if(bytes.byteLength<8||bytes.byteLength>LOCAL_TRANSFER_CHUNK+7)throw new Error('Invalid transfer frame length');
  const h=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  const index=h.getUint16(1),offset=h.getUint32(3);
  if(h.getUint8(0)!==1||index>=LOCAL_TRANSFER_MAX_FILES||offset>LOCAL_TRANSFER_MAX_FILE_BYTES)throw new Error('Invalid transfer frame header');
  return {index,offset,payload:bytes.subarray(7)};
}
/** Narrow browser DataChannel interface, must be constructed with iceTransportPolicy:'relay'. */
export interface LocalDataChannel { readyState:string; bufferedAmount:number; send(bytes:Uint8Array):void }
export interface LocalFrameAck { index:number; nextOffset:number }
/** waitAck MUST subscribe before send; one outstanding frame bounds receiver memory/disk queue. */
export async function sendLocalFrames(channel:LocalDataChannel,frames:AsyncIterable<Uint8Array>,signal:AbortSignal,deadline:number,
  waitAck:(frame:LocalFrameAck,signal:AbortSignal)=>Promise<LocalFrameAck>):Promise<void>{
  for await(const frame of frames){
    const until=Math.min(deadline,Date.now()+LOCAL_TRANSFER_IDLE);
    while(channel.bufferedAmount+frame.byteLength>LOCAL_TRANSFER_HIGH_WATER){
      if(signal.aborted||channel.readyState!=='open'||Date.now()>=until)throw new Error('Transfer interrupted or receiver stalled');
      await new Promise<void>(r=>setTimeout(r,20));
    }
    if(signal.aborted||channel.readyState!=='open'||Date.now()>=until)throw new Error('Transfer cancelled or expired');
    const {index,offset,payload}=decodeLocalFrame(frame);
    const expected={index,nextOffset:offset+payload.length};
    // Install listener before send, race acknowledgement against an actual timeout/abort.
    const receiptController=new AbortController();
    const ack=waitAck(expected,receiptController.signal);
    let timer:ReturnType<typeof setTimeout>|undefined;
    let onAbort:()=>void=()=>undefined;
    const timeout=new Promise<never>((_,reject)=>{
      onAbort=()=>{reject(new Error('Transfer cancelled'));};
      signal.addEventListener('abort',onAbort,{once:true});
      timer=setTimeout(()=>reject(new Error('Receiver did not acknowledge written chunk')),Math.max(1,until-Date.now()));
    });
    try{
      const receipt=Promise.race([ack,timeout]);
      try{channel.send(frame);}catch(e){void receipt.catch(()=>undefined);throw e;}
      const received=await receipt;
      if(received.index!==expected.index||received.nextOffset!==expected.nextOffset)throw new Error('Invalid receiver acknowledgement');
      if(signal.aborted||Date.now()>=until)throw new Error('Transfer cancelled or expired');
    }finally{receiptController.abort();clearTimeout(timer);signal.removeEventListener('abort',onAbort);}
  }
  // DataChannel acceptance is NOT a successful import. Wait for separately authenticated receiver receipt.
}
