// Хранилище своих видео для кинозала. Node 18.15+, yt-dlp и FFmpeg для импорта по ссылке. Слушает только localhost, наружу через Caddy (HTTPS).
import {importVideo,inspectVideo,inspectPlaylist,compress,videoPage,VideoImportError} from './import-video.mjs';
import {streamVideo,streamSize,removeStream} from './stream-video.mjs';
import http from 'node:http';
import process from 'node:process';
import {Buffer} from 'node:buffer';
import {URL} from 'node:url';
import {createReadStream,createWriteStream} from 'node:fs';
import {mkdir,readdir,rm,stat,unlink,rename,readFile,writeFile,statfs} from 'node:fs/promises';
import {randomBytes,createHash,timingSafeEqual} from 'node:crypto';
import {pipeline} from 'node:stream/promises';
import {join} from 'node:path';
const DIR=process.env.MEDIA_DIR||'/var/lib/timor-media',PORT=Number(process.env.PORT||8787);
// Сайт, APK (Capacitor) и EXE (страница из file://). Доступ защищён токеном, не источником.
const ORIGINS=['https://timurcall.web.app','https://localhost','null','file://'],OWNER='boxtimur003@gmail.com';
const KEY='AIzaSyBrTeyaF7ldjd5h4Nq8DMGpJyL4YRd5ytw'; // открытый веб-ключ проекта
const LOOKUP=process.env.LOOKUP_URL||'https://identitytoolkit.googleapis.com/v1/accounts:lookup?key='+KEY;
const NAME=/^[a-f0-9]{32}\.(mp4|webm|m3u8)$/,SEGMENT=/^[a-f0-9]{32}-[0-9]{1,6}\.ts$/,RESERVE=1024**3;
// The optional media credential is independent of Firebase and stays on the server as a hash.
const MEDIA_HASH=process.env.MEDIA_CODE_SHA256||'';
async function isOwner(req){
  const authorization=req.headers.authorization||'';
  if(authorization.startsWith('Media ')){
    const code=authorization.slice(6);
    if(!/^[a-f0-9]{64}$/.test(MEDIA_HASH)||!/^[a-f0-9]{48}$/.test(code))return false;
    return timingSafeEqual(createHash('sha256').update(code).digest(),Buffer.from(MEDIA_HASH,'hex'));
  }
  if(!authorization.startsWith('Bearer '))return false;
  const idToken=authorization.slice(7);if(!idToken)return false;
  const r=await globalThis.fetch(LOOKUP,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({idToken}),signal:globalThis.AbortSignal.timeout(8000)});
  const u=r.ok&&(await r.json()).users?.[0];
  return !!u&&!u.disabled&&u.emailVerified===true&&u.email?.toLowerCase()===OWNER;
}
const json=(res,code,data)=>{res.writeHead(code,{'Content-Type':'application/json'});res.end(JSON.stringify(data))};
async function serve(req,res,name){
  const path=join(DIR,name),{size}=await stat(path);
  const type=name.endsWith('.mp4')?'video/mp4':name.endsWith('.webm')?'video/webm':name.endsWith('.m3u8')?'application/vnd.apple.mpegurl':'video/mp2t',m=/^bytes=(\d*)-(\d*)$/.exec(req.headers.range||'');
  let start=0,end=size-1;
  if(m&&(m[1]||m[2])){
    if(m[1]){start=Number(m[1]);if(m[2])end=Math.min(Number(m[2]),end)}else start=Math.max(0,size-Number(m[2]));
    if(start>end){res.writeHead(416,{'Content-Range':'bytes */'+size});return res.end()}
  }
  res.writeHead(m?206:200,{'Content-Type':type,'Cache-Control':name.endsWith('.m3u8')?'no-store':'private, max-age=60','Content-Length':end-start+1,'Accept-Ranges':'bytes',...(m?{'Content-Range':`bytes ${start}-${end}/${size}`}:{})});
  if(req.method==='HEAD')return res.end();
  await pipeline(createReadStream(path,{start,end}),res);
}
// Один фоновый импорт на сервер. Закрытие страницы не прерывает работу.
let job={state:'idle'},uploads=0;
const progress=(stage,percent,detail={})=>{if(job.state==='running')job={...job,state:'running',stage,percent:Math.round(percent),...detail}};
// Свой файл сжимается в фоне так же, как скачанный.
async function shrink(part,id,ext,title){
  const out=join(DIR,id+'.small.mp4');
  try{
    const ready=await compress(part,out,DIR,RESERVE,progress);
    const name=id+'.'+(ready===out?'mp4':ext);
    await writeFile(join(DIR,name+'.title'),title);await rename(ready,join(DIR,name));
    job={...job,state:'done',file:{name,title}};
  }catch{job={state:'failed',error:'Не удалось сохранить видео.'}}
  finally{await rm(part,{force:true});await rm(out,{force:true})}
}
async function startImport(req,res,mode="import"){
  if(Number(req.headers['content-length'])>8192)return json(res,413,{error:'Ссылка слишком длинная.'});
  let body='';
  req.setEncoding('utf8');
  for await(const chunk of req.iterator({destroyOnReturn:false})){
    if(body.length+chunk.length>8192){
      req.resume();
      return json(res,413,{error:'Ссылка слишком длинная.'});
    }
    body+=chunk;
  }
  let input;
  try{input=JSON.parse(body)}catch{return json(res,400,{error:'Неверный формат запроса.'})}
  if(mode==='playlist'){try{return json(res,200,await inspectPlaylist(input?.url))}catch(e){return json(res,422,{error:e.message})}}
  const page=videoPage(input?.url);
  if(!page)return json(res,400,{error:'Вставьте HTTPS-ссылку на ролик VK Видео, Rutube или YouTube.'});
  if(job.state==='running'||uploads)return json(res,409,{error:'Дождитесь окончания текущей загрузки.'});
  if(mode==='inspect'){try{return json(res,200,await inspectVideo(page,DIR,RESERVE))}catch(e){return json(res,422,{error:e.message})}}
  const purpose=input?.purpose==='prefetch'?'prefetch':'show',scope=/^[A-Za-z0-9_-]{1,128}$/.test(input?.scope||'')?input.scope:'';
  job={state:'running',stage:'download',percent:0,purpose,scope,source:page};
  const estimate=input?.estimate&&typeof input.estimate==='object'?{title:String(input.estimate.title||'Видео').slice(0,120),estimatedBytes:Number(input.estimate.estimatedBytes)||0}:null;
  const run=async()=>{if(input?.progressive===true){
    try{return await streamVideo(page,DIR,RESERVE,estimate,progress)}catch(e){if(e.streamReady)throw e;job={state:'running',stage:'download',percent:0,purpose,scope,source:page};}
  }return importVideo(page,DIR,RESERVE,progress)};
  void run().then(
    file=>{job={state:'done',file,purpose,scope,source:page}},
    e=>{job={state:'failed',purpose,scope,source:page,error:e instanceof VideoImportError||e.streamReady?e.message:'Не удалось сохранить видео. Проверьте файл, FFmpeg и место на диске.'}}
  );
  return json(res,202,job);
}
await mkdir(DIR,{recursive:true});
// После аварийного перезапуска очистить временные файлы.
for(const f of await readdir(DIR))if(/\.(part|small\.mp4)$/.test(f))await rm(join(DIR,f),{force:true});
  else if(/^\.import-[a-f0-9]{32}$/.test(f))await rm(join(DIR,f),{recursive:true,force:true});
const server=http.createServer(async(req,res)=>{
  try{
    const origin=req.headers.origin;
    res.setHeader('Vary','Origin');
    if(ORIGINS.includes(origin))res.setHeader('Access-Control-Allow-Origin',origin);
    res.setHeader('Access-Control-Allow-Headers','Authorization, Content-Type');
    res.setHeader('Access-Control-Allow-Methods','GET, POST, PUT, DELETE, OPTIONS');
    if(req.method==='OPTIONS'){res.writeHead(204);return res.end()}
    const url=new URL(req.url,'http://x'),file=url.pathname.match(/^\/v\/([^/]+)$/)?.[1];
    if(file&&(NAME.test(file)||SEGMENT.test(file))&&['GET','HEAD'].includes(req.method))return await serve(req,res,file);
    if(!await isOwner(req))return json(res,401,{error:'Доступ только владельцу.'});
    res.setHeader('Cache-Control','no-store');
    if(url.pathname==='/inspect'&&req.method==='POST')return await startImport(req,res,'inspect');
    if(url.pathname==='/playlist'&&req.method==='POST')return await startImport(req,res,'playlist');
    if(url.pathname==='/import'){
      if(req.method==='POST')return await startImport(req,res);
      if(req.method==='GET'){const d=await statfs(DIR);return json(res,200,{...job,freeBytes:d.bavail*d.bsize})}
    }
    if(req.method==='GET'&&url.pathname==='/list'){
      const importing=job.state==='running';
      const out=[];
      for(const f of await readdir(DIR))if(NAME.test(f))out.push({name:f,size:f.endsWith('.m3u8')?await streamSize(DIR,f.slice(0,32)):(await stat(join(DIR,f))).size,title:await readFile(join(DIR,f+'.title'),'utf8').catch(()=>f)});
      const d=await statfs(DIR);
      return json(res,200,{files:out,importing,free:d.bavail*d.bsize});
    }
    if(req.method==='PUT'&&url.pathname==='/upload'){
      if(job.state==='running')return json(res,409,{error:'Дождитесь окончания импорта по ссылке.'});
      uploads++;
      try{
        const title=(url.searchParams.get('title')||'').slice(0,120),ext=title.toLowerCase().match(/\.(mp4|webm)$/)?.[1];
        const length=Number(req.headers['content-length']),d=await statfs(DIR);
        if(!ext)return json(res,400,{error:'Нужен файл MP4 или WebM.'});
        if(!Number.isSafeInteger(length)||length<=0)return json(res,400,{error:'Не указан корректный размер файла.'});
        if(length>d.bavail*d.bsize-RESERVE)return json(res,507,{error:'На сервере не хватает места.'});
        const name=randomBytes(16).toString('hex')+'.'+ext,part=join(DIR,name+'.part');
        try{await pipeline(req,createWriteStream(part));if((await stat(part)).size!==length)throw Error('обрыв')}
        catch(e){await unlink(part).catch(()=>{});throw e}
        job={state:'running',stage:'compress',percent:0,purpose:'show',scope:/^[A-Za-z0-9_-]{1,128}$/.test(url.searchParams.get('scope')||'')?url.searchParams.get('scope'):''};
        void shrink(part,name.slice(0,32),ext,title);
        return json(res,202,job);
      }finally{uploads--}
    }
    if(req.method==='DELETE'&&file&&NAME.test(file)){
      if(job.state==='running'&&job.streamFile?.name===file)return json(res,409,{error:'Дождитесь окончания загрузки.'});
      if(file.endsWith('.m3u8'))await removeStream(DIR,file.slice(0,32));else{await unlink(join(DIR,file));await unlink(join(DIR,file+'.title')).catch(()=>{})}
      return json(res,200,{ok:true});
    }
    json(res,404,{error:'Не найдено.'});
  }catch(e){
    if(!res.headersSent)json(res,e.code==='ENOENT'?404:500,{error:'Ошибка сервера.'});else res.destroy();
  }
});
server.requestTimeout=0; // большие файлы загружаются дольше пяти минут
server.listen(PORT,'127.0.0.1');
