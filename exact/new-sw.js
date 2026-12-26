// Сеть проверяется на каждом запросе, даже если в HTTP-кеше есть старая версия.
// Офлайн-копия используется только при отсутствии связи. Данные входа не трогаем.
const CACHE='timor-web-v67';
const TEMP_DIAG_PATH='/owner-self-diagnostic';
const isTempDiagnostic=url=>url.pathname===TEMP_DIAG_PATH||url.pathname.startsWith(TEMP_DIAG_PATH+'/');
self.addEventListener('message',event=>{if(event.data&&Object.keys(event.data).length===1&&event.data.protocol==='timor-owner-self-diag-v1'&&event.ports?.length===1)event.ports[0].postMessage({protocol:'timor-owner-self-diag-v1'});});
self.addEventListener('install',()=>self.skipWaiting());
self.addEventListener('activate',event=>{
  event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('timor-web-')&&k!==CACHE).map(k=>caches.delete(k)))).then(async()=>{for(const name of await caches.keys()){if(!name.startsWith('timor-web-'))continue;const cache=await caches.open(name);const keys=await cache.keys();await Promise.all(keys.filter(k=>isTempDiagnostic(new URL(k.url))).map(k=>cache.delete(k)));}}).then(()=>self.clients.claim()));
});
self.addEventListener('fetch',event=>{
  const url=new URL(event.request.url);
  if(event.request.method!=='GET'||url.origin!==self.location.origin||url.pathname.startsWith('/__/'))return;
  if(isTempDiagnostic(url))return;
  const keyURL=new URL(url);keyURL.searchParams.delete('tc_update');
  const key=new Request(keyURL.href,{method:'GET',headers:event.request.headers});
  event.respondWith((async()=>{
    try{
      const response=await fetch(event.request,{cache:'no-cache'});
      if(response.ok){const cache=await caches.open(CACHE);await cache.put(key,response.clone()).catch(()=>{})}
      return response;
    }catch{
      return (await caches.match(key))||Response.error();
    }
  })());
});
