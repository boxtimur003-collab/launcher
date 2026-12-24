import {spawn} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import {readdir,readFile,stat,statfs,unlink,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {setInterval,clearInterval,setTimeout,clearTimeout} from 'node:timers';
import process from 'node:process';
export const streamThreshold=estimated=>estimated>=1024**3?100*1024**2:50*1024**2;
const bounded=(n)=>Number.isFinite(n)&&n>0?n:0;
const safeId=id=>/^[a-f0-9]{32}$/.test(id);
export async function streamFiles(dir,id){
 if(!safeId(id))throw Error('Invalid stream id');
 return (await readdir(dir)).filter(n=>n===id+'.m3u8'||n===id+'.m3u8.tmp'||n===id+'.m3u8.title'||new RegExp('^'+id+'-[0-9]{1,6}\\.ts(?:\\.tmp)?$').test(n));
}
export async function removeStream(dir,id){await Promise.all((await streamFiles(dir,id)).map(n=>unlink(join(dir,n)).catch(()=>{})))}
export async function streamSize(dir,id){let size=0;for(const n of await streamFiles(dir,id)){if(n.endsWith('.ts')||n.endsWith('.m3u8'))size+=(await stat(join(dir,n)).catch(()=>({size:0}))).size}return size}
export function hlsArgs(dir,id){
 return ['-hide_banner','-loglevel','error','-i','pipe:0','-map','0:v:0','-map','0:a:0?','-c:v','copy','-c:a','aac','-b:a','96k','-f','hls','-hls_time','6','-hls_list_size','0','-hls_playlist_type','event','-hls_flags','independent_segments+temp_file','-hls_segment_filename',join(dir,id+'-%06d.ts'),join(dir,id+'.m3u8')];
}
// Progressive streaming is possible for a compatible combined source. If that
// source is unavailable BEFORE publication, caller can use ordinary import.
export async function streamVideo(url,dir,reserve,estimate,progress){
 const id=randomBytes(16).toString('hex'),name=id+'.m3u8',title=String(estimate?.title||'Видео').slice(0,120),total=bounded(estimate?.estimatedBytes),threshold=streamThreshold(total);
 const source=spawn(process.env.YT_DLP||'yt-dlp',['--ignore-config','--no-cache-dir','--use-extractors','vk,rutube,rutube:embed,youtube','--no-playlist','--match-filters','!is_live','--socket-timeout','20','--retries','2','--no-progress','--format','best[height<=720][vcodec^=avc1][acodec!=none]/best[height<=720][vcodec^=h264][acodec!=none]','-o','-','--',url],{stdio:['ignore','pipe','pipe']});
 const ff=spawn('ffmpeg',hlsArgs(dir,id),{stdio:['pipe','ignore','pipe']});
 let downloaded=0,ready=false,finished=false,failure='',sourceError='',ffError='',scanning=false;
 const stopped=(p)=>p.exitCode!==null||p.signalCode!==null;
 const stop=reason=>{if(failure)return;failure=reason;for(const p of [source,ff])if(!stopped(p))p.kill('SIGKILL')};
 source.stderr.setEncoding('utf8').on('data',x=>sourceError=(sourceError+x).slice(-2000));
 ff.stderr.setEncoding('utf8').on('data',x=>ffError=(ffError+x).slice(-2000));
 source.stdout.on('data',chunk=>{downloaded+=chunk.length});
 source.stdout.on('error',()=>stop('Поток загрузки оборвался.'));
 ff.stdin.on('error',()=>{if(!stopped(ff))stop('FFmpeg не смог принять поток.')});
 source.stdout.pipe(ff.stdin);
 const scan=async()=>{
  if(scanning||finished)return;scanning=true;
  try{
   const disk=await statfs(dir);if(disk.bavail*disk.bsize<=reserve){stop('Недостаточно места на сервере.');return}
   const manifest=await readFile(join(dir,name),'utf8').catch(()=>''),segments=(manifest.match(/^#EXTINF:/gm)||[]).length;
   if(!ready&&segments>=2&&downloaded>=threshold){await writeFile(join(dir,name+'.title'),title);ready=true}
   progress('stream',total?Math.min(99,downloaded/total*100):0,{downloadedBytes:downloaded,totalBytes:total||null,streamReady:ready,streamFile:ready?{name,title}:null});
  }finally{scanning=false}
 };
 const poll=setInterval(()=>void scan().catch(()=>stop('Не удалось проверить диск.')),1000);
 const timeout=setTimeout(()=>stop('Время загрузки истекло.'),3*60*60*1000);
 const result=p=>new Promise(resolve=>{p.once('error',()=>resolve(-1));p.once('close',code=>resolve(code))});
 try{
  const [a,b]=await Promise.all([result(source),result(ff)]);
  const manifest=await readFile(join(dir,name),'utf8').catch(()=> '');
  if(failure||a!==0||b!==0||!manifest.includes('#EXT-X-ENDLIST')||!manifest.includes('#EXTINF:')){
   // Do not remove published fragments viewers may already be watching.
   const err=Error(failure||'Поток недоступен: '+(sourceError||ffError).replace(/https?:\/\/[^\s]+/g,'[ссылка]').slice(-350));
   err.streamReady=ready;throw err;
  }
  await writeFile(join(dir,name+'.title'),title);
  return {name,title,size:await streamSize(dir,id)};
 }catch(e){if(!ready)await removeStream(dir,id);else{
   // Already published complete segments remain playable, but a failed event
   // must become a finite recording rather than an endlessly loading stream.
   const manifest=await readFile(join(dir,name),'utf8').catch(()=> '');
   if(manifest.includes('#EXTINF:')&&!manifest.includes('#EXT-X-ENDLIST'))await writeFile(join(dir,name),manifest.trimEnd()+'\n#EXT-X-ENDLIST\n').catch(()=>{});
   await writeFile(join(dir,name+'.title'),title+' (неполная загрузка)').catch(()=>{});
  }throw e}
 finally{finished=true;clearTimeout(timeout);clearInterval(poll);for(const p of [source,ff])if(!stopped(p))p.kill('SIGKILL')}
}
