/** New private attachments. Legacy references must remain in the original RTDB reader. */
// Deliberate build-time gate: no Firebase flag read or bearer-token request in default builds.
export const VPS_CLIENT_PILOT=false;
export const VPS_ORIGIN='https://31-56-196-196.sslip.io';
const API=VPS_ORIGIN+'/chat-media/v1/attachments';
export const isVpsId=id=>/^vps-[a-f0-9]{32}$/.test(id);
const hashPattern=/^[a-f0-9]{64}$/;
const kinds=['voice','circle','media','file'];
const limit=kind=>(kind==='voice'||kind==='circle'?8:20)*1048576;
const hash=async b=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await b.arrayBuffer())),x=>x.toString(16).padStart(2,'0')).join('');
// A compromised/misconfigured relay must not force a large JSON allocation.
async function boundedJSON(response,max=4096){
 const reader=response.body?.getReader();
 if(!reader)throw Error('Медиасервер не вернул данные.');
 const chunks=[];let count=0;
 try{while(true){const {done,value}=await reader.read();if(done)break;count+=value.byteLength;if(count>max){await reader.cancel();throw Error('Ответ медиасервера слишком большой.')}chunks.push(value)}}
 finally{reader.releaseLock()}
 return JSON.parse(await new Blob(chunks).text());
}
export function enabledConfig(snap){
 if(!snap||snap.metadata?.fromCache!==false||snap.metadata.hasPendingWrites===true)throw Error('Не удалось проверить настройки хранения. Повторите отправку.');
 if(!snap.exists())return false;
 const d=snap.data();
 if(d?.protocol!==1||typeof d.enabled!=='boolean')throw Error('Неизвестный протокол хранения.');
 return d.enabled;
}
export function createChatStorage(getUser, fetcher=fetch, pilot=VPS_CLIENT_PILOT){
 async function request(url,options={},signal){
  if(pilot!==true)throw Error('Экспериментальное хранилище отключено.');
  const u=getUser();if(!u?.uid)throw Error('Войдите в аккаунт.');
  const token=await u.getIdToken();
  if(getUser()?.uid!==u.uid)throw Error('Аккаунт изменился.');
  const controller=new AbortController();const stop=()=>controller.abort();
  if(signal?.aborted)stop();else signal?.addEventListener('abort',stop,{once:true});
  const timer=setTimeout(stop,180000);
  try{
   const r=await fetcher(url,{...options,signal:controller.signal,credentials:'omit',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer',headers:{...options.headers,Authorization:'Bearer '+token}});
   if(!r.ok){
    let error;try{error=(await boundedJSON(r)).error}catch{}
    throw Error(typeof error==='string'?error.slice(0,200):'Медиасервер: HTTP '+r.status);
   }
   if(getUser()?.uid!==u.uid)throw Error('Аккаунт изменился.');
   return {response:r,uid:u.uid,finish:()=>{controller.abort();clearTimeout(timer);signal?.removeEventListener('abort',stop)}};
  }catch(e){controller.abort();clearTimeout(timer);signal?.removeEventListener('abort',stop);throw e}
 }
 async function upload(blob,kind,name,scope){
  if(pilot!==true)throw Error('Экспериментальное хранилище отключено.');
  if(!kinds.includes(kind)||!scope)throw Error('Не указан чат.');
  if(!blob.size||blob.size>limit(kind))throw Error('Файл превышает лимит '+limit(kind)/1048576+' МБ.');
  const uidBeforeHash=getUser()?.uid;if(!uidBeforeHash)throw Error('Войдите в аккаунт.');
  const sha256=await hash(blob);
  if(getUser()?.uid!==uidBeforeHash)throw Error('Аккаунт изменился.');
  const {response,uid,finish}=await request(API,{method:'POST',body:blob,headers:{'Content-Type':blob.type||'application/octet-stream','X-Timor-Scope':JSON.stringify(scope),'X-Timor-Kind':kind,'X-Timor-Name':encodeURIComponent(name.slice(0,100)),'X-Timor-Size':String(blob.size),'X-Timor-Sha256':sha256}});
  try{
   const d=await boundedJSON(response);
   if(getUser()?.uid!==uid||!isVpsId(d.id)||d.kind!==kind||d.size!==blob.size||d.sha256!==sha256||typeof d.name!=='string')throw Error('Сервер не подтвердил файл.');
   return '[[file:'+d.id+':'+kind+':'+d.name.replace(/[\[\]:]/g,'_').slice(0,60)+']]';
  }finally{finish()}
 }
 async function download(id,kind,signal){
  if(pilot!==true)throw Error('Экспериментальное хранилище отключено.');
  if(!isVpsId(id)||!kinds.includes(kind))throw Error('Неверная ссылка.');
  const {response,uid,finish}=await request(API+'/'+id,{},signal);
  try{
   const size=Number(response.headers.get('X-Timor-Size')),sha=response.headers.get('X-Timor-Sha256')||'',mime=response.headers.get('Content-Type')||'';
   if(response.headers.get('X-Timor-Kind')!==kind||!hashPattern.test(sha)||!Number.isSafeInteger(size)||size<=0||size>limit(kind)||Number(response.headers.get('Content-Length'))!==size)throw Error('Неверные данные файла.');
   const valid=kind==='file'?mime==='application/octet-stream':kind==='voice'?['audio/webm','audio/ogg','audio/mp4','audio/mpeg','audio/wav'].includes(mime):kind==='circle'?['video/webm','video/mp4'].includes(mime):['image/png','image/jpeg','image/gif','image/webp','video/mp4','video/webm'].includes(mime);
   if(!valid)throw Error('Недопустимый формат.');
   const reader=response.body?.getReader();
   if(!reader)throw Error('Не удалось открыть файл.');
   const chunks=[];let count=0;
   try{while(true){const {done,value}=await reader.read();if(done)break;count+=value.byteLength;if(count>size){await reader.cancel();throw Error('Размер файла изменился.')}chunks.push(value)}}finally{reader.releaseLock()}
   const blob=new Blob(chunks,{type:mime});
   if(count!==size||await hash(blob)!==sha||getUser()?.uid!==uid)throw Error('Файл не прошёл проверку.');
   return {blob,mime,size};
  }finally{finish()}
 }
 return {upload,download};
}
