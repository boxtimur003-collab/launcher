/* Обновление только файлов веб-приложения. Вход Firebase, медиакод,
   оформление и пользовательские данные намеренно не трогаем. */
(()=> {
  let updating=false;
  async function updateSite(button){
    if(updating)return;
    updating=true;
    if(button){button.disabled=true;button.textContent='Обновляем…';button.setAttribute('aria-busy','true')}
    try{
      if('serviceWorker' in navigator){
        const registrations=await navigator.serviceWorker.getRegistrations();
        await Promise.allSettled(registrations.filter(r=>{
          const worker=r.active||r.waiting||r.installing;
          return worker&&new URL(worker.scriptURL).origin===location.origin&&new URL(worker.scriptURL).pathname==='/sw.js';
        }).map(r=>r.unregister()));
      }
      if('caches' in window){
        const keys=await caches.keys();
        await Promise.allSettled(keys.filter(k=>k.startsWith('timor-web-')).map(k=>caches.delete(k)));
      }
    }catch{ /* уникальный URL всё равно загружает страницу заново */ }
    const url=new URL(location.href);
    url.searchParams.set('tc_update',Date.now().toString(36));
    location.replace(url.href);
  }
  window.tcUpdateSite=updateSite;
  document.addEventListener('click',e=>{
    const button=e.target instanceof Element?e.target.closest('[data-update-site]'):null;
    if(button){e.preventDefault();void updateSite(button)}
  });
})();
