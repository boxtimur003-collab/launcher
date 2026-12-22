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
  if(host==='rutube.ru'){
    const id=u.pathname.match(/^\/(?:video(?:\/private)?|shorts|(?:play\/)?embed)\/([a-z0-9]{32})\/?$/i)?.[1];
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

async function download(url,dir,reserve){
  const available=await freeBytes(dir)-reserve;
  if(available<=0)throw new VideoImportError(noSpace);
  const child=spawn(process.env.YT_DLP||'yt-dlp',[
    '--ignore-config','--no-cache-dir','--use-extractors','vk,rutube,rutube:embed',
    '--no-playlist','--match-filters','!is_live','--abort-on-unavailable-fragments',
    '--socket-timeout','20','--retries','3','--fragment-retries','3',
    '--max-filesize',String(available),'--no-progress','--no-simulate',
    '--print','after_move:%(title)j','-t','mp4','-o','video.%(ext)s','--',url
  ],{cwd:dir,detached:true,stdio:['ignore','pipe','pipe']});
  let output='',errors='',failure='';
  child.stdout.setEncoding('utf8').on('data',s=>{output=(output+s).slice(-16384)});
  child.stderr.setEncoding('utf8').on('data',s=>{errors=(errors+s).slice(-4096)});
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
    if(code!==0||!output.trim())throw new VideoImportError(unavailable);
    const title=JSON.parse(output.trim());
    return String(title).replace(/\s+/g,' ').trim().slice(0,120);
  }finally{clearTimeout(timeout);clearInterval(watch)}
}

export async function importVideo(url,dir,reserve){
  const id=randomBytes(16).toString('hex'),name=id+'.mp4';
  const work=join(dir,'.import-'+id),source=join(work,'video.mp4'),target=join(dir,name);
  await mkdir(work,{mode:0o700});
  try{
    const title=await download(url,work,reserve)||name;
    // Не публикуем обрывки, страницы ошибок или аудио без видео.
    const {stdout}=await probe('ffprobe',['-v','error','-protocol_whitelist','file',
      '-f','mov','-select_streams','V:0','-show_entries','stream=width,height:format=duration','-of','json',source],
      {timeout:30000});
    const {streams,format}=JSON.parse(stdout);
    if(!(streams?.[0]?.width>0&&streams[0].height>0&&Number(format?.duration)>0))throw new VideoImportError(unavailable);
    if(await freeBytes(dir)<reserve)throw new VideoImportError(noSpace);
    const {size}=await stat(source);
    await writeFile(target+'.title',title);
    try{await rename(source,target)}catch(e){await unlink(target+'.title').catch(()=>{});throw e}
    return {name,title,size};
  }finally{await rm(work,{recursive:true,force:true})}
}
