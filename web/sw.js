// Сеть проверяется на каждом запросе, даже если в HTTP-кеше есть старая версия.
// Офлайн-копия используется только при отсутствии связи. Данные входа не трогаем.
const CACHE='timor-web-v55';
self.addEventListener('install',()=>self.skipWaiting());
self.addEventListener('activate',event=>{
  event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('timor-web-')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim()));
});
self.addEventListener('fetch',event=>{
  const url=new URL(event.request.url);
  if(event.request.method!=='GET'||url.origin!==self.location.origin||url.pathname.startsWith('/__/')||url.pathname.startsWith('/chat-media/')||event.request.headers.has('Authorization'))return;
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
