// Сеть проверяется на каждом запросе, даже если в HTTP-кеше есть старая версия.
// Офлайн-копия используется только при отсутствии связи. Данные входа не трогаем.
const CACHE='timor-web-v65';
self.addEventListener('install',()=>self.skipWaiting());
// Help is a separately reviewed, online-only route. Never give it a cached
// offline response. Keep ordinary route cache/version behavior unchanged.
function isHelpPath(pathname){
  try{pathname=decodeURIComponent(pathname)}catch{/* retain original path */}
  return pathname==='/help'||pathname.startsWith('/help/');
}
async function purgeHelpEntries(cacheName){
  const cache=await caches.open(cacheName);
  for(const request of await cache.keys()){
    const url=new URL(request.url);
    if(url.origin===self.location.origin&&isHelpPath(url.pathname))await cache.delete(request);
  }
}
self.addEventListener('activate',event=>{
  event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('timor-web-')&&k!==CACHE).map(k=>caches.delete(k))).then(()=>keys.includes(CACHE)?purgeHelpEntries(CACHE).catch(()=>{}):undefined)).then(()=>self.clients.claim()));
});
self.addEventListener('fetch',event=>{
  const url=new URL(event.request.url);
  if(event.request.method!=='GET'||url.origin!==self.location.origin||url.pathname.startsWith('/__/'))return;
  if(isHelpPath(url.pathname)){event.respondWith(fetch(event.request,{cache:'no-store'}));return;}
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
