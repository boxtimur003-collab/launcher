// Хранилище своих видео для кинозала. Node 18.15+, yt-dlp и FFmpeg для импорта по ссылке. Слушает только localhost, наружу через Caddy (HTTPS).
import {importVideo,compress,videoPage,VideoImportError} from './import-video.mjs';
import http from 'node:http';
import process from 'node:process';
import {URL} from 'node:url';
import {createReadStream,createWriteStream} from 'node:fs';
import {mkdir,readdir,rm,stat,unlink,rename,readFile,writeFile,statfs} from 'node:fs/promises';
import {randomBytes} from 'node:crypto';
import {pipeline} from 'node:stream/promises';
import {join} from 'node:path';
const DIR=process.env.MEDIA_DIR||'/var/lib/timor-media',PORT=Number(process.env.PORT||8787);
// Сайт, APK (Capacitor) и EXE (страница из file://). Доступ защищён токеном, не источником.
const ORIGINS=['https://timurcall.web.app','https://localhost','null','file://'],OWNER='boxtimur003@gmail.com';
const KEY='AIzaSyBrTeyaF7ldjd5h4Nq8DMGpJyL4YRd5ytw'; // открытый веб-ключ проекта
const LOOKUP=process.env.LOOKUP_URL||'https://identitytoolkit.googleapis.com/v1/accounts:lookup?key='+KEY;
const NAME=/^[a-f0-9]{32}\.(mp4|webm)$/,RESERVE=1024**3;
async function isOwner(req){
  const idToken=req.headers.authorization?.replace(/^Bearer /,'');if(!idToken)return false;
  const r=await globalThis.fetch(LOOKUP,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({idToken})});
  const u=r.ok&&(await r.json()).users?.[0];
  return !!u&&!u.disabled&&u.emailVerified===true&&u.email?.toLowerCase()===OWNER;
}
const json=(res,code,data)=>{res.writeHead(code,{'Content-Type':'application/json'});res.end(JSON.stringify(data))};
async function serve(req,res,name){
  const path=join(DIR,name),{size}=await stat(path);
  const type=name.endsWith('.mp4')?'video/mp4':'video/webm',m=/^bytes=(\d*)-(\d*)$/.exec(req.headers.range||'');
  let start=0,end=size-1;
  if(m&&(m[1]||m[2])){
    if(m[1]){start=Number(m[1]);if(m[2])end=Math.min(Number(m[2]),end)}else start=Math.max(0,size-Number(m[2]));
    if(start>end){res.writeHead(416,{'Content-Range':'bytes */'+size});return res.end()}
  }
  res.writeHead(m?206:200,{'Content-Type':type,'Content-Length':end-start+1,'Accept-Ranges':'bytes',...(m?{'Content-Range':`bytes ${start}-${end}/${size}`}:{})});
  if(req.method==='HEAD')return res.end();
  await pipeline(createReadStream(path,{start,end}),res);
}
// Один фоновый импорт на сервер. Закрытие страницы не прерывает работу.
let job={state:'idle'},uploads=0;
const progress=(stage,percent)=>{if(job.state==='running')job={state:'running',stage,percent:Math.round(percent)}};
// Свой файл сжимается в фоне так же, как скачанный.
async function shrink(part,id,ext,title){
  const out=join(DIR,id+'.small.mp4');
  try{
    const ready=await compress(part,out,DIR,RESERVE,progress);
    const name=id+'.'+(ready===out?'mp4':ext);
    await writeFile(join(DIR,name+'.title'),title);await rename(ready,join(DIR,name));
    job={state:'done',file:{name,title}};
  }catch{job={state:'failed',error:'Не удалось сохранить видео.'}}
  finally{await rm(part,{force:true});await rm(out,{force:true})}
}
async function startImport(req,res){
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
  const page=videoPage(input?.url);
  if(!page)return json(res,400,{error:'Вставьте HTTPS-ссылку на ролик VK Видео или Rutube.'});
  if(job.state==='running'||uploads)return json(res,409,{error:'Дождитесь окончания текущей загрузки.'});
  job={state:'running',stage:'download',percent:0};
  void importVideo(page,DIR,RESERVE,progress).then(
    file=>{job={state:'done',file}},
    e=>{job={state:'failed',error:e instanceof VideoImportError?e.message:'Не удалось сохранить видео. Проверьте файл, FFmpeg и место на диске.'}}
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
    if(file&&NAME.test(file)&&['GET','HEAD'].includes(req.method))return await serve(req,res,file);
    if(!await isOwner(req))return json(res,401,{error:'Доступ только владельцу.'});
    res.setHeader('Cache-Control','no-store');
    if(url.pathname==='/import'){
      if(req.method==='POST')return await startImport(req,res);
      if(req.method==='GET')return json(res,200,job);
    }
    if(req.method==='GET'&&url.pathname==='/list'){
      const importing=job.state==='running';
      const out=[];
      for(const f of await readdir(DIR))if(NAME.test(f))out.push({name:f,size:(await stat(join(DIR,f))).size,title:await readFile(join(DIR,f+'.title'),'utf8').catch(()=>f)});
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
        if(!length||length>d.bavail*d.bsize-RESERVE)return json(res,507,{error:'На сервере не хватает места.'});
        const name=randomBytes(16).toString('hex')+'.'+ext,part=join(DIR,name+'.part');
        try{await pipeline(req,createWriteStream(part));if((await stat(part)).size!==length)throw Error('обрыв')}
        catch(e){await unlink(part).catch(()=>{});throw e}
        job={state:'running',stage:'compress',percent:0};
        void shrink(part,name.slice(0,32),ext,title);
        return json(res,202,job);
      }finally{uploads--}
    }
    if(req.method==='DELETE'&&file&&NAME.test(file)){
      await unlink(join(DIR,file));await unlink(join(DIR,file+'.title')).catch(()=>{});
      return json(res,200,{ok:true});
    }
    json(res,404,{error:'Не найдено.'});
  }catch(e){
    if(!res.headersSent)json(res,e.code==='ENOENT'?404:500,{error:'Ошибка сервера.'});else res.destroy();
  }
});
server.requestTimeout=0; // большие файлы загружаются дольше пяти минут
server.listen(PORT,'127.0.0.1');
