import {callVps} from './bridge.js';
import {parseVideo,atVideoEnd} from './cinema-core.js';
const sources={vk:'VK Видео',youtube:'YouTube',rutube:'Rutube',file:'Файл',reddit:'Reddit'};
export function albumId(str){
  try{
    const u=new URL(str);
    if(u.username||u.password||u.port||u.protocol!=='https:'||! /^(?:(?:m|www)\.)?(vkvideo\.ru|vk\.com|vk\.ru)$/.test(u.hostname))return null;
    return (u.searchParams.get('z')||u.pathname).match(/(?:^|\/)(?:video\/playlist\/|playlist\/|videos|video_album)(-?\d+)_(\d+)(?:\/|$)/)?.slice(1)??null;
  }catch{return null}
}
export const canResume=(s,host,now)=>!!s?.url&&s.playing===false&&parseVideo(s.url)?.kind!=='reddit'&&!!parseVideo(s.url)&&Number.isFinite(host?.at)&&Math.abs(now-host.at)<18000;
export function filtered(items,source,q){
  return items.filter(x=>(!source||parseVideo(x.url)?.kind===source)&&[x.title,x.folder,x.url].join(' ').toLowerCase().includes(q.trim().toLowerCase()));
}
const el=(tag,txt='',cls='')=>{const n=document.createElement(tag);n.className=cls;n.textContent=txt;return n};
const button=(txt,fn,cls='')=>{const b=el('button',txt,cls);b.type='button';b.onclick=fn;return b};
const stamp=t=>Math.floor(t/60)+':'+String(Math.floor(t%60)).padStart(2,'0');
export function mountHall(root,{D,db,auth,room,me,owner,resume,select}){
 const ref=k=>D.ref(db,k==='shelf'||k.startsWith('shelf/')?'cinemaLibrary/'+room+k.slice(5):'watch/'+room+'/'+k),off=[];
 let live=true,state,host,offset=0,connected=false,tab=0,items={},results=[],busy=false;
 const sid=D.push(ref('sessions')).key;
 const watch=(k,fn)=>off.push(D.onValue(ref(k),s=>{if(live)fn(s.val())},()=>message('Проверьте доступ к залу.')));
 const info=el('small'),msg=el('p','','hall-msg'),tabs=el('nav','','hall-tabs'),body=el('div','','hall-body'),grid=el('div','','hall-cards');
 const message=t=>{msg.textContent=t;msg.hidden=!t};message('');
 const run=async fn=>{try{await fn()}catch(e){if(live)message(e.message?.startsWith('Кино:')?e.message.slice(5):'Не удалось сохранить. Проверьте подключение и доступ к залу.')}};
 const now=()=>Date.now()+offset;
 const play=button('▶ Продолжить вместе',()=>run(async()=>{
   if(!connected||!canResume(state,host,now()))return;
   await D.set(ref('requests/'+me),{sid:host.sid,at:D.serverTimestamp(),url:state.url,version:state.at});
 }),'cinema-primary');
 const status=()=>{
   const online=connected&&Number.isFinite(host?.at)&&Math.abs(now()-host.at)<18000;
   info.textContent=owner?(connected?'Вы ведущий':'Нет связи'):(online?'● Ведущий в зале':'Ожидаем ведущего');
   play.hidden=owner||!connected||!canResume(state,host,now());
 };
 const presence=()=>{if(owner&&connected&&live)void run(()=>D.set(ref('host'),{sid,at:D.serverTimestamp()}));status()};
 const timer=setInterval(presence,6000);
 off.push(D.onValue(D.ref(db,'.info/serverTimeOffset'),s=>offset=s.val()||0));
 off.push(D.onValue(D.ref(db,'.info/connected'),s=>{connected=s.val()===true;presence()}));
 watch('host',v=>{host=v;status()});
 if(owner){
   const handle=s=>{
     const v=s.val();
     if(!live||!connected||v?.sid!==sid||host?.sid!==sid||!canResume(state,host,now())||v.url!==state.url||v.version!==state.at||Math.abs(now()-v.at)>7000)return;
     resume(v.url,v.version);
   };
   off.push(D.onChildAdded(ref('requests'),handle),D.onChildChanged(ref('requests'),handle));
 }
 const input=(hint,max=120)=>{const n=el('input');n.placeholder=hint;n.maxLength=max;n.setAttribute('aria-label',hint);return n};
 const query=input('Название, папка или ссылка',2048),source=el('select'),line=el('div','','hall-line');
 source.setAttribute('aria-label','Источник');
 for(const [k,v] of Object.entries({'':'Все сайты',...sources}))source.add(new Option(v,k));
 const editor=el('details'),form=el('div','','hall-editor'),url=input('Ссылка на видео или плейлист VK',2048),title=input('Название видео'),folder=input('Папка или название подборки',60);
 const keyFor=u=>Object.keys(items).find(k=>items[k]?.url===u);
 const save=async(x,queue=false)=>{
   const v=parseVideo(x.url);if(!v)throw Error('Кино: Проверьте ссылку.');
   const k=keyFor(x.url)||D.push(ref('shelf')).key;
   await D.update(ref('shelf/'+k),{url:x.url,title:x.title||items[k]?.title||sources[v.kind]+' · '+x.url.split('/').pop().slice(0,40),folder:x.folder??items[k]?.folder??'',...(x.image?{image:x.image}:{}),...(queue?{rank:Date.now()}:{})});
   return k;
 };
 async function search(album){
   if(busy)return;
   busy=true;message('Ищем…');
   try{
     const data={result:await callVps(D,db,auth.currentUser,{action:'search',album:album||null,q:query.value.trim(),source:album?'vk':source.value})};
     if(!live)return;
     if(!Array.isArray(data.result))throw Error();
     results=data.result.filter(x=>parseVideo(x.url)).map(x=>({...x,folder:album?folder.value.trim()||'VK · '+album.join('_'):''}));
     change(4);message(results.length?'':'Ничего не найдено.');
   }catch(e){if(live)message(e.message||'Поиск недоступен. Можно добавить прямую ссылку.')}
   finally{busy=false}
 }
 const add=button('Сохранить',()=>run(async()=>{
   const u=url.value.trim(),album=albumId(u);
   if(album)return search(album);
   await save({url:u,title:title.value.trim(),folder:folder.value.trim()});
   url.value=title.value='';editor.open=false;query.value=source.value='';change(1);
 }),'cinema-primary');
 form.append(url,title,folder,add);editor.append(el('summary','＋ Видео или плейлист VK'),form);
 const external=button('Открыть поиск на сайте',()=>{
   const q=encodeURIComponent(query.value.trim());
   if(!q)return message('Введите название видео.');
   const base={vk:'https://vkvideo.ru/?q=',youtube:'https://www.youtube.com/results?search_query=',rutube:'https://rutube.ru/search/?query='}[source.value];
   if(!base)return message('Выберите VK Видео, YouTube или Rutube.');
   window.open(base+q,'_blank','noopener,noreferrer');
 });
 const lookup=button('Найти',()=>{if(query.value.trim().length<2)return message('Введите хотя бы два символа.');if(!['vk','youtube'].includes(source.value))return message('Выберите VK Видео или YouTube для поиска в сети.');void search()});
 line.append(query,source);if(owner)line.append(lookup);
 const all=button('Сохранить подборку',()=>run(async()=>{
   if(busy)return;busy=true;all.disabled=true;
   try{const patch={};for(const x of results){const k=keyFor(x.url)||D.push(ref('shelf')).key;for(const f of ['url','title','folder','image'])patch[k+'/'+f]=x[f]||''}await D.update(ref('shelf'),patch);if(live){query.value=source.value='';change(1)}}finally{all.disabled=false;busy=false}
 }));
 const start=async x=>{
   const k=x.key||await save(x);if(!live)return;
   await select(x.url,atVideoEnd(x.pos,x.length)?0:x.pos||0);
   if(live){await D.update(ref('shelf/'+k),{rank:null,seen:D.serverTimestamp()});change(-1)}
 };
 // Очередь: кнопка «Следующее» и автозапуск, когда видео доиграло.
 const queued=()=>Object.entries(items).map(([key,x])=>({...x,key})).filter(x=>x.rank&&x.url!==state?.url&&parseVideo(x.url)).sort((a,b)=>a.rank-b.rank)[0];
 let nextTimer=0,wasPlaying='',auto=true;
 try{auto=localStorage.getItem('tc.cinema.auto')!=='0'}catch{}
 const nextBar=el('div','','hall-next'),nextButton=button('',()=>run(async()=>{clearTimeout(nextTimer);message('');const x=queued();if(x)await start(x)}),'cinema-primary');
 const autoBox=el('input'),autoLabel=el('label','','setting-switch');autoBox.type='checkbox';autoBox.setAttribute('role','switch');autoBox.checked=auto;
 autoLabel.append(el('span','Включать следующее само','setting-switch-label'),autoBox);
 autoBox.onchange=()=>{auto=autoBox.checked;try{localStorage.setItem('tc.cinema.auto',auto?'1':'0')}catch{}if(!auto){clearTimeout(nextTimer);message('')}};
 nextBar.append(nextButton,autoLabel);
 const drawNext=()=>{const x=queued();nextButton.hidden=!x;nextButton.textContent=x?'⏭ Следующее: '+(x.title||'видео'):''};
 const ended=s=>{
   const finished=!!s&&!s.playing&&s.url===wasPlaying&&atVideoEnd(s.pos,s.length);
   wasPlaying=s?.playing?s.url:'';
   if(s?.playing||!finished)clearTimeout(nextTimer);
   if(!finished||!auto||!queued())return;
   message('Следующее видео через 5 секунд. Чтобы отменить, выключите переключатель.');
   nextTimer=setTimeout(()=>{const x=queued();if(!live||!x||state?.url!==s.url||state.playing)return;message('');void run(()=>start(x))},5000);
 };
 const render=()=>{
   if(owner)drawNext();
   grid.replaceChildren();all.hidden=!owner||tab!==4||!results.length;
   let list=Object.entries(items).map(([key,x])=>({...x,key})).filter(x=>parseVideo(x.url));
   if(tab===2)list=list.filter(x=>x.rank).sort((a,b)=>a.rank-b.rank);
   if(tab===3)list=list.filter(x=>x.seen).sort((a,b)=>b.seen-a.seen);
   if(tab===4)list=results;
   else list=filtered(list,source.value,query.value);
   grid.classList.toggle('hall-list',tab!==0);
   if(!list.length)grid.append(el('p',tab===2?'Очередь пуста':tab===3?'Здесь появятся просмотренные видео':owner?'Добавьте видео или измените фильтр.':'Ведущий пока не добавил видео.'));
   list.forEach((x,i)=>{
     const v=parseVideo(x.url),card=el('article'),poster=el('div',sources[v.kind],'hall-art '+v.kind),meta=el('div','','hall-meta'),actions=el('div','','hall-actions');
     const image=x.image||(v.kind==='youtube'?'https://i.ytimg.com/vi/'+new URL(v.src).pathname.split('/').pop()+'/mqdefault.jpg':'');
     if(image&&/^https:\/\//.test(image)){const img=el('img');img.alt='';img.loading='lazy';img.referrerPolicy='no-referrer';img.onerror=()=>img.remove();img.src=image;poster.append(img)}
     meta.append(el('strong',(tab===2?i+1+'. ':'')+x.title),el('small',[sources[v.kind],x.folder,x.seen?stamp(x.pos||0):''].filter(Boolean).join(' · ')));
     if(x.length>0){const bar=el('progress');bar.max=x.length;bar.value=x.pos||0;meta.append(bar)}
     if(owner){
       actions.append(button(x.pos&&!atVideoEnd(x.pos,x.length)?'▶ '+stamp(x.pos):'▶ Смотреть',()=>run(()=>start(x)),'cinema-primary'));
       actions.append(button(x.rank?'Убрать из очереди':'＋ В очередь',()=>run(()=>x.rank?D.update(ref('shelf/'+x.key),{rank:null}):save(x,true))));
       if(tab===2&&i>0)actions.append(button('↑ Выше',()=>run(()=>D.update(ref('shelf'),{[x.key+'/rank']:list[i-1].rank,[list[i-1].key+'/rank']:x.rank}))));
       if(tab===4)actions.append(button('Сохранить',()=>run(async()=>{await save(x);message('Сохранено')})));
       if(tab===1)actions.append(button('Копировать',()=>run(async()=>{await navigator.clipboard.writeText(x.url);message('Ссылка скопирована')})),button('Изменить',()=>{url.value=x.url;title.value=x.title;folder.value=x.folder||'';editor.open=true;title.focus()}),button('Удалить',()=>{if(confirm('Удалить из зала «'+x.title+'»?'))void run(()=>D.remove(ref('shelf/'+x.key)))}));
     }
     card.append(poster,meta,actions);grid.append(card);
   });
 };
 function change(n){if(n===4&&!source.value)source.value='vk';if(tab===4&&n!==4){query.value='';source.value=''}tab=n;external.hidden=n!==4;body.hidden=n<0;message('');Array.from(tabs.children).forEach((b,i)=>b.setAttribute('aria-pressed',String(i===n+1)));render()}
 ;['Вместе','Афиша','Ссылки','Очередь','История',...(owner?['Поиск']:[])].forEach((s,i)=>tabs.append(button(s,()=>change(i-1))));
 query.oninput=source.onchange=()=>{if(tab===4){results=[];message('Выберите источник и нажмите «Найти».')}render()};
 query.onkeydown=e=>{if(e.key==='Enter'&&owner&&tab===4)lookup.click()};
 if(owner)body.append(editor);body.append(line,external,all,grid);
 root.replaceChildren(info,play,...(owner?[nextBar]:[]),tabs,msg,body);change(-1);status();
 if(!owner){tabs.hidden=true;return ()=>{live=false;clearInterval(timer);off.forEach(f=>f());root.replaceChildren()}}
 // Preserve newer entries and remember a completed import even if the last film is removed.
 const migration=run(async()=>{
   const legacy=await D.get(D.ref(db,'watch/'+room+'/shelf'));
   if(!live||!legacy.exists())return;
   await D.runTransaction(ref('shelf'),v=>v===null?{...legacy.val(),_imported:true}:undefined);
 });
 watch('shelf',v=>{items=v||{};drawNext();if(tab>=0)render()});
 let last=0,previous='';
 watch('state',s=>{
   state=s;status();
   if(owner){ended(s);drawNext()}
   if(!owner||!s?.url||!parseVideo(s.url)||!connected)return;
   if(s.playing&&s.url===previous&&Date.now()-last<10000)return;
   last=Date.now();previous=s.url;
   void run(async()=>{
     await migration;if(!live||state?.url!==s.url)return;
     const k=keyFor(s.url);
     const key=k||await save({url:s.url});
     if(live)await D.update(ref('shelf/'+key),{pos:s.pos||0,seen:D.serverTimestamp(),...(s.length>0?{length:s.length}:{})});
   });
 });
 return ()=>{live=false;clearTimeout(nextTimer);clearInterval(timer);off.forEach(f=>f());root.replaceChildren();if(owner)void D.runTransaction(ref('host'),v=>v?.sid===sid?null:undefined).catch(()=>{})};
}
