import fs from 'node:fs/promises';
import {createReadStream,createWriteStream} from 'node:fs';
import {createHash,randomBytes} from 'node:crypto';
import path from 'node:path';
import {Transform} from 'node:stream';
import {pipeline} from 'node:stream/promises';
import {MediaError,normalizeScope} from './access.mjs';
export const ID=/^vps-[a-f0-9]{32}$/;
export const KINDS=new Set(['voice','circle','media','file']);
export const MAX_BYTES=20*1024*1024;
const VOICE_BYTES=8*1024*1024;
const HASH=/^[a-f0-9]{64}$/;
export const DEFAULT_LIMITS={maxBytes:MAX_BYTES,userBytes:512*1024*1024,totalBytes:8*1024**3,reserveBytes:1024**3,userFiles:1000,totalFiles:20000,maxUploads:8,maxUserUploads:2};
const fail=(code,msg)=>new MediaError(code,msg);
export function safeName(value){
 if(typeof value!=='string')return 'file';
 // Filenames are metadata only; never used for filesystem paths.
 // eslint-disable-next-line no-control-regex -- reject control characters in Content-Disposition metadata.
 return value.normalize('NFKC').replace(/[<>:"/\\|?*[\]\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/g,'_').replace(/^[.\s]+|[.\s]+$/g,'').slice(0,100)||'file';
}
export function disposition(name,inline=false){
 const ascii=safeName(name).replace(/[^\x20-\x7e]/g,'_').replace(/["\\]/g,'_');
 return `${inline?'inline':'attachment'}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(safeName(name)).replace(/['()*]/g,x=>'%'+x.charCodeAt(0).toString(16).toUpperCase())}`;
}
const EXT_DENY=/\.(?:exe|dll|msi|bat|cmd|ps1|sh|js|mjs|cjs|vbs|scr|com|hta|jar|apk|html?|svg|xhtml|php|py|reg|lnk|desktop)$/i;
const mimeBase=s=>typeof s==='string'?s.split(';')[0].trim().toLowerCase():'';
function sniff(head){
 const b=head;const hex=b.subarray(0,16).toString('hex'),ascii=b.toString('latin1');
 if(hex.startsWith('89504e470d0a1a0a'))return 'image/png';
 if(hex.startsWith('ffd8ff'))return 'image/jpeg';
 if(ascii.startsWith('GIF87a')||ascii.startsWith('GIF89a'))return 'image/gif';
 if(b.length>=12&&ascii.startsWith('RIFF')&&ascii.slice(8,12)==='WEBP')return 'image/webp';
 if(hex.startsWith('1a45dfa3')&&/webm/i.test(ascii))return 'webm';
 if(b.length>=12&&ascii.slice(4,8)==='ftyp')return 'mp4';
 if(ascii.startsWith('OggS'))return 'ogg';
 if(ascii.startsWith('RIFF')&&ascii.slice(8,12)==='WAVE')return 'audio/wav';
 if(ascii.startsWith('ID3')||b.length>2&&b[0]===255&&(b[1]&224)===224)return 'audio/mpeg';
 if(hex.startsWith('4d5a')||hex.startsWith('7f454c46')||/^(feedface|feedfacf|cefaedfe|cffaedfe|cafebabe)/.test(hex)||ascii.startsWith('#!'))return 'executable';
 if(/^\s*(?:<!doctype\s+html|<html\b|<svg\b|<\?xml\b|<script\b)/i.test(ascii.replace(/^\ufeff/,'')))return 'active';
 return 'unknown';
}
export function validatedType(kind,declared,head,name){
 const guess=sniff(head),mime=mimeBase(declared);
 if(kind==='file'){
   if(EXT_DENY.test(name)||guess==='executable'||guess==='active'||/^(?:text\/html|image\/svg\+xml|application\/(?:javascript|x-msdownload|x-sh)|text\/javascript)$/.test(mime))throw fail(415,'Исполняемые файлы и активный HTML/SVG не поддерживаются.');
   return 'application/octet-stream'; // arbitrary allowed files always download as inert bytes
 }
 const allowed=kind==='voice'?['audio/webm','audio/ogg','audio/mp4','audio/mpeg','audio/wav']:kind==='circle'?['video/webm','video/mp4']:['image/png','image/jpeg','image/gif','image/webp','video/mp4','video/webm'];
 const expected=guess==='webm'?(kind==='voice'?'audio/webm':'video/webm'):guess==='mp4'?(kind==='voice'?'audio/mp4':'video/mp4'):guess==='ogg'?'audio/ogg':guess;
 if(!allowed.includes(mime)||mime!==expected)throw fail(415,'Тип файла не соответствует содержимому или не поддерживается.');
 return mime;
}
export function parseUpload(req,maxBytes=MAX_BYTES){
 const h=req.headers;
 if(typeof h['x-timor-scope']!=='string'||h['x-timor-scope'].length>1024)throw fail(400,'Не указан чат.');
 let scope;try{scope=normalizeScope(JSON.parse(h['x-timor-scope']))}catch{throw fail(400,'Некорректный чат.')}
 if(!scope)throw fail(400,'Некорректный чат.');
 const kind=h['x-timor-kind'];
 if(!KINDS.has(kind)||typeof h['x-timor-name']!=='string'||h['x-timor-name'].length>1200)throw fail(400,'Некорректный тип или имя файла.');
 let raw;try{raw=decodeURIComponent(h['x-timor-name']);}catch{throw fail(400,'Некорректное имя файла.')}
 const name=safeName(raw),size=Number(h['x-timor-size']),checksum=h['x-timor-sha256'];
 const cap=Math.min(maxBytes,kind==='voice'||kind==='circle'?VOICE_BYTES:maxBytes);
 if(!Number.isSafeInteger(size)||size<=0)throw fail(400,'Не указан размер файла.');
 if(size>cap)throw fail(413,`Файл превышает лимит ${Math.floor(cap/1048576)} МБ.`);
 if(h['content-length']!==undefined&&Number(h['content-length'])!==size)throw fail(400,'Размер запроса не совпадает с объявленным.');
 if(typeof checksum!=='string'||!HASH.test(checksum))throw fail(400,'Не указана контрольная сумма файла.');
 return {scope,kind,name,size,checksum,mime:mimeBase(h['content-type'])};
}
export function rangeFor(raw,size){
 if(raw===undefined)return {partial:false,start:0,end:size-1};
 if(typeof raw!=='string')return null;
 const m=/^bytes=(\d*)-(\d*)$/.exec(raw);
 if(!m||(!m[1]&&!m[2]))return null;
 if(!m[1]){const n=Number(m[2]);if(!Number.isSafeInteger(n)||n<=0)return null;return {partial:true,start:Math.max(0,size-n),end:size-1}}
 const start=Number(m[1]),end=m[2]?Number(m[2]):size-1;
 if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start>=size||start>end)return null;
 return {partial:true,start,end:Math.min(end,size-1)};
}
const allowedStored=(kind,mime)=>kind==='file'?mime==='application/octet-stream':(kind==='voice'?['audio/webm','audio/ogg','audio/mp4','audio/mpeg','audio/wav']:kind==='circle'?['video/webm','video/mp4']:['image/png','image/jpeg','image/gif','image/webp','video/mp4','video/webm']).includes(mime);
function validMeta(x,id){
 return x&&x.id===id&&typeof x.owner==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(x.owner)&&normalizeScope(x.scope)&&KINDS.has(x.kind)&&typeof x.mime==='string'&&allowedStored(x.kind,x.mime)&&typeof x.name==='string'&&safeName(x.name)===x.name&&Number.isSafeInteger(x.size)&&x.size>0&&x.size<=MAX_BYTES&&typeof x.sha256==='string'&&HASH.test(x.sha256)&&Number.isSafeInteger(x.createdAt);
}
async function syncFile(file){const fd=await fs.open(file,'r');try{await fd.sync()}finally{await fd.close()}}
export async function makeStorage(root,overrides={}){
 const limits={...DEFAULT_LIMITS,...overrides};
 if(!Number.isSafeInteger(limits.maxBytes)||limits.maxBytes<1||limits.maxBytes>MAX_BYTES)throw Error('Invalid maximum upload size');
 await fs.mkdir(root,{recursive:true,mode:0o700});
 const users=new Map();let total=0,totalFiles=0,reserved=0,reservedFiles=0,active=0;
 const use=uid=>users.get(uid)??{bytes:0,files:0,reserved:0,active:0};
 for(const entry of await fs.readdir(root,{withFileTypes:true})){
   if(/^vps-[a-f0-9]{32}\.part$/.test(entry.name)&&entry.isDirectory()){
     // Only private partial directories made by this service, never legacy RTDB or cinema.
     await fs.rm(path.join(root,entry.name),{recursive:true,force:true});continue;
   }
   if(!ID.test(entry.name))continue;
   if(!entry.isDirectory()||entry.isSymbolicLink())throw Error('Chat storage integrity check failed');
   const meta=await getMeta(entry.name);const u=use(meta.owner);u.bytes+=meta.size;u.files++;users.set(meta.owner,u);total+=meta.size;totalFiles++;
 }
 async function getMeta(id){
   if(!ID.test(id))throw fail(404,'Файл не найден.');
   try{
     const dir=path.join(root,id),m=path.join(dir,'record.json'),b=path.join(dir,'blob');
     const dirStat=await fs.lstat(dir),ms=await fs.lstat(m),bs=await fs.lstat(b);
     if(!dirStat.isDirectory()||dirStat.isSymbolicLink()||!ms.isFile()||ms.isSymbolicLink()||ms.size>8192||!bs.isFile()||bs.isSymbolicLink())throw Error('bad metadata');
     const x=JSON.parse(await fs.readFile(m,'utf8'));
     if(!validMeta(x,id)||bs.size!==x.size)throw Error('bad metadata');
     return x;
   }catch(e){if(e.code==='ENOENT')throw fail(404,'Файл не найден.');throw fail(503,'Файл временно недоступен.');}
 }
 async function reserve(uid,size){
   const disk=await fs.statfs(root);
   const free=Number(disk.bavail)*Number(disk.bsize);
   const u=use(uid);
   if(active>=limits.maxUploads||u.active>=limits.maxUserUploads)throw fail(429,'Слишком много одновременных загрузок.');
   if(total+reserved+size>limits.totalBytes||u.bytes+u.reserved+size>limits.userBytes||totalFiles+reservedFiles>=limits.totalFiles||u.files+u.active>=limits.userFiles)throw fail(507,'Достигнут лимит хранения файлов.');
   if(!Number.isFinite(free)||free-reserved-size<limits.reserveBytes)throw fail(507,'Недостаточно места на сервере.');
   active++;reserved+=size;reservedFiles++;u.active++;u.reserved+=size;users.set(uid,u);
   let released=false;
   return committed=>{
     if(released)return;released=true;active--;reserved-=size;reservedFiles--;u.active--;u.reserved-=size;
     if(committed){u.bytes+=size;u.files++;total+=size;totalFiles++;}
     if(!u.bytes&&!u.files&&!u.active)users.delete(uid);
   };
 }
 async function save(req,owner,input,reauthorize){
   const release=await reserve(owner,input.size);
   const id='vps-'+randomBytes(16).toString('hex'),tmp=path.join(root,id+'.part'),dest=path.join(root,id);
   let committed=false,created=false;
   try{
     await fs.mkdir(tmp,{mode:0o700});created=true;
     let bytes=0,head=Buffer.alloc(0);const hash=createHash('sha256');
     const counter=new Transform({transform(chunk,_encoding,callback){
       bytes+=chunk.length;
       if(bytes>input.size)return callback(fail(413,'Объём файла больше объявленного.'));
       hash.update(chunk);if(head.length<4096)head=Buffer.concat([head,chunk.subarray(0,4096-head.length)]);
       callback(null,chunk);
     }});
     const blobPath=path.join(tmp,'blob');
     await pipeline(req,counter,createWriteStream(blobPath,{flags:'wx',mode:0o600}));
     if(bytes!==input.size)throw fail(400,'Загрузка прервалась: размер не совпадает.');
     const sha256=hash.digest('hex');
     if(sha256!==input.checksum)throw fail(422,'Контрольная сумма не совпадает. Повторите отправку.');
     const mime=validatedType(input.kind,input.mime,head,input.name);
     await reauthorize(); // membership/gate and verified identity remain current through upload
     const meta={id,owner,scope:input.scope,kind:input.kind,name:input.name,mime,size:bytes,sha256,createdAt:Date.now()};
     const record=path.join(tmp,'record.json');
     await fs.writeFile(record,JSON.stringify(meta),{flag:'wx',mode:0o600});
     await syncFile(blobPath);await syncFile(record);
     await fs.rename(tmp,dest);committed=true;
     return meta;
   }finally{
     if(!committed&&created)await fs.rm(tmp,{recursive:true,force:true}).catch(()=>{});
     release(committed);
   }
 }
 function stream(id,start,end){return createReadStream(path.join(root,id,'blob'),{start,end})}
 return {getMeta,save,stream,limits,maxBytes:limits.maxBytes};
}
