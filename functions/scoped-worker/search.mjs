// Existing provider-search request contract, no download or provider auth interception.
const failure=(code,message)=>Object.assign(Error(message),{code});
export const scopedSearch=verify=>async data=>{
  await verify();
  const {source,q,album}=data||{};
  if(!['vk','youtube'].includes(source)||typeof q!=='string'||q.length>2048||(!album&&q.trim().length<2))throw failure('invalid-argument','Проверьте запрос.');
  if(album&&(source!=='vk'||!Array.isArray(album)||album.length!==2||!/^-?\d+$/.test(album[0])||!/^\d+$/.test(album[1])))throw failure('invalid-argument','Проверьте плейлист.');
  const key=source==='vk'?process.env.CINEMA_VK_TOKEN:process.env.CINEMA_YOUTUBE_KEY;
  if(!key)throw failure('failed-precondition','Поиск не настроен.');
  try{
    if(source==='youtube'){
      const params=new URLSearchParams({q:q.slice(0,160),type:'video',videoEmbeddable:'true',part:'snippet',maxResults:'24'});
      const res=await fetch('https://www.googleapis.com/youtube/v3/search?'+params,{headers:{'X-Goog-Api-Key':key},signal:AbortSignal.timeout(9000)});
      if(!res.ok)throw Error();
      return (await res.json()).items.map(v=>({url:'https://youtu.be/'+v.id.videoId,title:v.snippet.title,image:v.snippet.thumbnails.medium?.url||''}));
    }
    const params=new URLSearchParams({access_token:key,v:'5.199',count:album?'100':'24',...(album?{owner_id:album[0],album_id:album[1]}:{q:q.slice(0,160),adult:'0'})});
    const res=await fetch('https://api.vk.com/method/video.'+(album?'get':'search'),{method:'POST',body:params,signal:AbortSignal.timeout(9000)});
    if(!res.ok)throw Error();
    const data=await res.json();
    return data.response.items.filter(v=>!v.is_private).map(v=>({url:'https://vkvideo.ru/video'+v.owner_id+'_'+v.id,title:v.title,image:v.image?.find(i=>i.width>=320)?.url||v.image?.[0]?.url||''}));
  }catch{throw failure('unavailable','Сервис видео недоступен.')}
};
