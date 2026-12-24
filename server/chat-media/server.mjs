import http from 'node:http';
import {pipeline} from 'node:stream/promises';
import {MediaError} from './access.mjs';
import {ID,disposition,parseUpload,rangeFor} from './storage.mjs';

export const API='/chat-media/v1';
const ORIGINS=new Set(['https://timurcall.web.app','https://localhost','http://localhost','null','file://']);
function limiter(limit,period,capacity=6000){
 const map=new Map();
 return key=>{
  const now=Date.now();let bucket=map.get(key);
  if(!bucket||now-bucket.start>=period){
   if(map.size>=capacity){for(const [id,b] of map)if(now-b.start>=period)map.delete(id);}
   if(map.size>=capacity&&!bucket)return false;
   bucket={start:now,count:0};map.set(key,bucket);
  }
  return ++bucket.count<=limit;
 };
}
function json(req,res,status,data){
 if(res.headersSent){res.destroy();return;}
 if(!req.complete&&req.method==='POST')res.setHeader('Connection','close');
 res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
 res.end(JSON.stringify(data));
}
export function createChatMediaServer({access,storage,rate={}}){
 const requestRate=limiter(rate.requests??240,60000),uploadRate=limiter(rate.uploads??20,600000);
 const globalPreAuth=limiter(rate.global??1200,60000,1);
 let authenticating=0;
 const server=http.createServer(async(req,res)=>{
  res.setHeader('Vary','Origin');res.setHeader('Cache-Control','private, no-store');res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('Content-Security-Policy',"default-src 'none'; sandbox");
  res.setHeader('Referrer-Policy','no-referrer');
  try{
   const origin=req.headers.origin;
   if(origin&&!ORIGINS.has(origin))throw new MediaError(403,'Источник не разрешён.');
   if(origin)res.setHeader('Access-Control-Allow-Origin',origin);
   res.setHeader('Access-Control-Allow-Headers','Authorization, Content-Type, X-Timor-Scope, X-Timor-Kind, X-Timor-Name, X-Timor-Size, X-Timor-Sha256, Range');
   res.setHeader('Access-Control-Allow-Methods','GET,HEAD,POST,OPTIONS');
   res.setHeader('Access-Control-Expose-Headers','Content-Length, Content-Range, Content-Disposition, Accept-Ranges, Retry-After, X-Timor-Sha256, X-Timor-Size, X-Timor-Kind');
   if(req.method==='OPTIONS'){res.writeHead(204);return res.end();}
   const url=new URL(req.url,'http://127.0.0.1');
   if(url.search)throw new MediaError(400,'Параметры передаются в заголовках.');
   const upload=url.pathname===API+'/attachments'&&req.method==='POST';
   const download=url.pathname.startsWith(API+'/attachments/')&&['GET','HEAD'].includes(req.method);
   if(!upload&&!download)throw new MediaError(404,'Не найдено.');
   if(!globalPreAuth('global')||authenticating>=32)throw new MediaError(429,'Сервер занят. Повторите позже.');
   const header=req.headers.authorization;
   let identity;
   authenticating++;
   try{identity=await access.identity(header);}finally{authenticating--;}
   if(!requestRate(identity.uid))throw new MediaError(429,'Слишком много запросов. Повторите позже.');
   if(upload){
     // Validate metadata and authorization before reading any file bytes.
     if(!uploadRate(identity.uid))throw new MediaError(429,'Слишком много загрузок. Повторите позже.');
     const input=parseUpload(req,storage.maxBytes);
     await access.authorize(identity,input.scope,true);
     const meta=await storage.save(req,identity.uid,input,async()=>{
       const current=await access.identity(header);
       if(current.uid!==identity.uid)throw new MediaError(403,'Аккаунт изменился.');
       await access.authorize(current,input.scope,true);
     });
     // Do not leak chat membership or UIDs: only the opaque new attachment descriptor.
     return json(req,res,201,{id:meta.id,kind:meta.kind,name:meta.name,mime:meta.mime,size:meta.size,sha256:meta.sha256});
   }
   const id=url.pathname.slice((API+'/attachments/').length);
   if(!ID.test(id))throw new MediaError(404,'Файл не найден.');
   const meta=await storage.getMeta(id);
   try{await access.authorize(identity,meta.scope,false);}
   catch(e){if(e instanceof MediaError&&e.status===403)throw new MediaError(404,'Файл не найден или нет доступа.');throw e;}
   const range=rangeFor(req.headers.range,meta.size);
   if(!range){
     res.writeHead(416,{'Content-Range':`bytes */${meta.size}`});return res.end();
   }
   res.writeHead(range.partial?206:200,{
     'Content-Type':meta.mime,'Content-Disposition':disposition(meta.name,meta.kind!=='file'),
     'Content-Length':range.end-range.start+1,'Accept-Ranges':'bytes','X-Timor-Sha256':meta.sha256,
     'X-Timor-Size':meta.size,'X-Timor-Kind':meta.kind,
     ...(range.partial?{'Content-Range':`bytes ${range.start}-${range.end}/${meta.size}`}:{}),
   });
   if(req.method==='HEAD')return res.end();
   await pipeline(storage.stream(id,range.start,range.end),res);
  }catch(e){
   // Do not write untrusted tokens, URLs, filenames or private Firebase data to logs.
   if(e instanceof MediaError){if(e.status===429)res.setHeader('Retry-After','60');return json(req,res,e.status,{error:e.message});}
   return json(req,res,503,{error:'Сервер временно недоступен. Повторите отправку.'});
  }
 });
 server.requestTimeout=180_000;server.headersTimeout=10_000;server.keepAliveTimeout=5_000;
 return server;
}
