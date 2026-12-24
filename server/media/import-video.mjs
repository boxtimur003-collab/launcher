import {spawn,execFile} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import {mkdir,rename,rm,stat,statfs,unlink,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import process from 'node:process';
import {setInterval,clearInterval,setTimeout,clearTimeout} from 'node:timers';
import {URL} from 'node:url';
import {promisify} from 'node:util';

export class VideoImportError extends Error {}
const probe=promisify(execFile);
const noSpace='На сервере не хватает места.';
const unavailable='Видео недоступно. Проверьте ссылку и доступ к ролику с сервера.';

// Передаём загрузчику только заново собранный адрес одного ролика.
export function videoPage(value){
  if(typeof value!=='string'||value.length>4096)return null;
  let u;
  try{u=new URL(value.trim())}catch{return null}
  if(u.protocol!=='https:'||u.port||u.username||u.password)return null;
  const host=u.hostname.replace(/^(?:www|m)\./,''),q=u.searchParams;
  if(host==='youtube.com'||host==='youtu.be'){
    const id=host==='youtu.be'?u.pathname.match(/^\/([A-Za-z0-9_-]{11})\/?$/)?.[1]:u.pathname==='/watch'?q.get('v'):u.pathname.match(/^\/(?:shorts|embed)\/([A-Za-z0-9_-]{11})\/?$/)?.[1];
    if(!id||! /^[A-Za-z0-9_-]{11}$/.test(id))return null;
    return 'https://www.youtube.com/watch?v='+id;
  }
  if(host==='rutube.ru'){
    const id=u.pathname.match(/^\/(?:(?:live\/)?video(?:\/private)?|shorts|(?:play\/)?embed)\/([a-z0-9]{32})\/?$/i)?.[1];
    const embed=u.pathname.match(/^\/(?:video|play)\/embed\/(\d{1,20})\/?$/)?.[1];
    if(!id&&!embed)return null;
    const url=new URL(id?'https://rutube.ru/video/'+id.toLowerCase()+'/':'https://rutube.ru/play/embed/'+embed);
    const p=q.get('p');
    if(p&&/^[\w-]{1,256}$/.test(p))url.searchParams.set('p',p);
    return url.href;
  }
  if(!['vk.com','vk.ru','vkvideo.ru','vkvideo.com','vksport.vkvideo.ru'].includes(host))return null;
  if(u.pathname==='/video_ext.php'){
    const oid=q.get('oid'),id=q.get('id'),hash=q.get('hash');
    if(!/^-?\d{1,20}$/.test(oid)||!/^\d{1,20}$/.test(id))return null;
    return 'https://vk.com/video_ext.php?oid='+oid+'&id='+id+(hash&&/^[\w-]{1,256}$/.test(hash)?'&hash='+hash:'');
  }
  const link=(q.get('z')||u.pathname).match(/^\/?((?:video|clip)-?\d{1,20}_\d{1,20})(?:\/|\?|$)/);
  if(!link)return null;
  const list=q.get('list');
  return 'https://vk.com/'+link[1]+(list&&/^(?:[a-f0-9]{1,128}|ln-[a-zA-Z0-9]{1,128})$/.test(list)?'?list='+list:'');
}

async function freeBytes(dir){
  const disk=await statfs(dir);
  return disk.bavail*disk.bsize;
}

export function playlistPage(value){
  if(typeof value!=='string'||value.length>4096)return null;
  let u;try{u=new URL(value)}catch{return null}
  if(u.protocol!=='https:'||u.port||u.username||u.password||!['vk.com','vk.ru','vkvideo.ru','vkvideo.com'].includes(u.hostname.replace(/^(www|m)\./,'')))return null;
  const path=u.searchParams.get('z')||u.pathname;
  const m=path.match(/(?:^|\/)(?:video\/playlist\/|playlist\/|video_album)(-?\d{1,20})_(-?\d{1,20})(?:\/|\?|$)/);
  if(!m)return null;
  return 'https://vkvideo.ru/playlist/'+m[1]+'_'+m[2];
}
export async function inspectPlaylist(value){
  const url=playlistPage(value);if(!url)throw new VideoImportError('Укажите ссылку на плейлист VK Видео.');
  try{
    const {stdout}=await probe(process.env.YT_DLP||'yt-dlp',['--ignore-config','--no-cache-dir','--use-extractors','vk:uservideos,vk','--flat-playlist','--playlist-end','100','--skip-download','--dump-single-json','--socket-timeout','15','--retries','0','--',url],{timeout:60000,maxBuffer:8*1024*1024});
    const p=JSON.parse(stdout),items=[],seen=new Set();
    for(const entry of p.entries||[]){const candidate=entry?.url||entry?.webpage_url||'';const id=String(entry?.id||'');const source=videoPage(candidate)||(/^-?\d+_\d+$/.test(id)?videoPage('https://vk.com/video'+id):null);if(!source||seen.has(source))continue;seen.add(source);items.push({url:source,title:String(entry.title||'Видео').slice(0,120)})}
    if(!items.length)throw Error('Плейлист пуст или недоступен.');
    return {url,title:String(p.title||'Плейлист VK').slice(0,120),items};
  }catch(e){throw new VideoImportError('Не удалось получить плейлист: '+String(e.stderr||e.message).replace(/https?:\/\/[^\s]+/g,'[ссылка]').slice(-320))}
}
const extractors='vk,rutube,rutube:embed,youtube';
export async function inspectVideo(url,dir,reserve){
  const free=await freeBytes(dir),available=Math.max(0,free-reserve);
  try{
    const {stdout}=await probe(process.env.YT_DLP||'yt-dlp',['--ignore-config','--no-cache-dir','--use-extractors',extractors,'--no-playlist','--match-filters','!is_live','--socket-timeout','15','--retries','0','-S','res:720','-t','mp4','--dump-single-json','--skip-download','--',url],{timeout:45000,maxBuffer:8*1024*1024});
    const v=JSON.parse(stdout);if(v.is_live||v._type==='playlist')throw new VideoImportError('Только отдельные записанные видео.');
    const size=f=>Number(f.filesize||f.filesize_approx)||0;
    const approx=Array.isArray(v.requested_formats)?v.requested_formats.reduce((a,f)=>a+size(f),0):size(v);
    return {title:String(v.title||'Видео').slice(0,120),estimatedBytes:approx||null,freeBytes:free,availableBytes:available,duration:Number(v.duration)||null};
  }catch(e){if(e instanceof VideoImportError)throw e;const reason=String(e.stderr||e.message||'').replace(/https?:\/\/[^\s]+/g,'[ссылка]').slice(-350);throw new VideoImportError('Не удалось получить сведения о ролике. '+reason)}
}
async function download(url,dir,reserve,progress){
  const available=await freeBytes(dir)-reserve;
  if(available<=0)throw new VideoImportError(noSpace);
  const child=spawn(process.env.YT_DLP||'yt-dlp',[
    '--ignore-config','--no-cache-dir','--use-extractors',extractors,
    '--no-playlist','--match-filters','!is_live','--abort-on-unavailable-fragments',
    '--socket-timeout','20','--retries','3','--fragment-retries','3',
    '--max-filesize',String(available),'-S','res:720','--concurrent-fragments','4','--progress','--newline','--no-simulate',
    '--progress-template','download:PCT %(progress._percent_str)s BYTES %(progress.downloaded_bytes)s TOTAL %(progress.total_bytes)s EST %(progress.total_bytes_estimate)s',
    '--print','after_move:TITLE %(title)j','-t','mp4','-o','video.%(ext)s','--',url
  ],{cwd:dir,detached:true,stdio:['ignore','pipe','pipe']});
  let output='',errors='',failure='';
  const percent=s=>{const p=[...s.matchAll(/PCT\s+([\d.]+)%\s+BYTES\s+(\S+)\s+TOTAL\s+(\S+)\s+EST\s+(\S+)/g)].pop();if(p)progress('download',Number(p[1]),{downloadedBytes:Number(p[2])||null,totalBytes:Number(p[3])||Number(p[4])||null})};
  child.stdout.setEncoding('utf8').on('data',s=>{output=(output+s).slice(-16384);percent(s)});
  child.stderr.setEncoding('utf8').on('data',s=>{errors=(errors+s).slice(-4096);percent(s)});
  const stop=reason=>{
    if(failure||!child.pid||child.exitCode!==null||child.signalCode!==null)return;
    failure=reason;
    // Останавливаем также дочерний FFmpeg на Linux.
    try{process.kill(-child.pid,'SIGKILL')}catch{child.kill('SIGKILL')}
  };
  const timeout=setTimeout(()=>stop('Время загрузки истекло.'),3*60*60*1000);
  const watch=setInterval(async()=>{
    if(await freeBytes(dir).catch(()=>0)<=reserve)stop(noSpace);
  },1000);
  try{
    const code=await new Promise((resolve,reject)=>{
      child.once('error',()=>reject(new VideoImportError('Не удалось запустить yt-dlp. Проверьте установку медиасервера.')));
      child.once('close',resolve);
    });
    if(failure)throw new VideoImportError(failure);
    if(/max-filesize|larger than max|no space left/i.test(errors))throw new VideoImportError(noSpace);
    const found=/^TITLE (.*)$/m.exec(output);
    if(code!==0||!found){
      const reason=[...errors.matchAll(/^ERROR: (.+)$/gm)].pop()?.[1].slice(0,200);
      throw new VideoImportError(reason?unavailable+' ('+reason+')':unavailable);
    }
    const title=JSON.parse(found[1]);
    return String(title).replace(/\s+/g,' ').trim().slice(0,120);
  }finally{clearTimeout(timeout);clearInterval(watch)}
}

// Сжатие до 720p H.264. Если не вышло или файл стал больше, остаётся исходный.
export async function compress(source,out,dir,reserve,progress){
  progress('compress',0);
  const {size}=await stat(source);
  if(await freeBytes(dir)-reserve<size)return source;
  let duration=0;
  try{duration=Number((await probe('ffprobe',['-v','error','-protocol_whitelist','file','-show_entries','format=duration','-of','csv=p=0',source],{timeout:30000})).stdout)}catch{return source}
  const child=spawn('ffmpeg',['-v','error','-nostats','-progress','pipe:1','-protocol_whitelist','file,pipe','-i',source,
    '-map','0:V:0','-map','0:a:0?','-vf','scale=-2:trunc(min(720\\,ih)/2)*2',
    '-c:v','libx264','-preset','veryfast','-crf','27','-maxrate','2M','-bufsize','4M','-pix_fmt','yuv420p',
    '-c:a','aac','-b:a','96k','-movflags','+faststart',out],{stdio:['ignore','pipe','ignore']});
  child.stdout.setEncoding('utf8').on('data',s=>{
    const t=[...s.matchAll(/out_time_us=(\d+)/g)].pop();
    if(t&&duration>0)progress('compress',Math.min(99,Number(t[1])/1e4/duration));
  });
  const timeout=setTimeout(()=>child.kill('SIGKILL'),6*60*60*1000);
  const code=await new Promise(resolve=>{child.once('error',()=>resolve(1));child.once('close',resolve)});
  clearTimeout(timeout);
  return code===0&&(await stat(out)).size<size?out:source;
}

export async function importVideo(url,dir,reserve,progress=()=>{}){
  const id=randomBytes(16).toString('hex'),name=id+'.mp4';
  const work=join(dir,'.import-'+id),source=join(work,'video.mp4'),target=join(dir,name);
  await mkdir(work,{mode:0o700});
  try{
    const title=await download(url,work,reserve,progress)||name;
    // Не публикуем обрывки, страницы ошибок или аудио без видео.
    const {stdout}=await probe('ffprobe',['-v','error','-protocol_whitelist','file',
      '-f','mov','-select_streams','V:0','-show_entries','stream=width,height:format=duration','-of','json',source],
      {timeout:30000});
    const {streams,format}=JSON.parse(stdout);
    if(!(streams?.[0]?.width>0&&streams[0].height>0&&Number(format?.duration)>0))throw new VideoImportError(unavailable);
    if(await freeBytes(dir)<reserve)throw new VideoImportError(noSpace);
    const ready=await compress(source,join(work,'small.mp4'),dir,reserve,progress);
    const {size}=await stat(ready);
    await writeFile(target+'.title',title);
    try{await rename(ready,target)}catch(e){await unlink(target+'.title').catch(()=>{});throw e}
    return {name,title,size};
  }finally{await rm(work,{recursive:true,force:true})}
}
