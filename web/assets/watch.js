import {changeInvite,parseInvite,inviteBase} from './invites.js';
import {renderCircle,recordCircle,cancelCircle,stopCircle} from './circles.js?v=32';
import {mountCast} from './cast.js?v=33';
import {mountLibrary} from './library.js?v=37';
import {mountHall} from './hall.js?v=31';
import {parseVideo,mountPlayer,targetTime,clampTime,atVideoEnd} from './cinema-core.js?v=30';
import {loadVoiceVolume,saveVoiceVolume,normalizeVoiceRoster} from './voice.js';
const V='https://www.gstatic.com/firebasejs/13.5.0/firebase-';
const {initializeApp}=await import(V+'app.js'),A=await import(V+'auth.js'),D=await import(V+'database.js'),F=await import(V+'firestore.js');
const app=initializeApp({apiKey:'AIzaSyBrTeyaF7ldjd5h4Nq8DMGpJyL4YRd5ytw',authDomain:'launcher-timor.firebaseapp.com',projectId:'launcher-timor',appId:'1:660323428101:web:abca786794bf8dfb68f96c',databaseURL:'https://launcher-timor-default-rtdb.asia-southeast1.firebasedatabase.app'});
const auth=A.getAuth(app),db=D.getDatabase(app),fs=F.getFirestore(app);
const $=id=>document.getElementById(id),R=p=>D.ref(db,p);
const name=async u=>(await F.getDoc(F.doc(fs,'users',u)).catch(()=>null))?.data()?.name||'Гость';
let me='',owner=false,id='',player=null,state=null,offset=0,shown='',rooms={},members=[],offRooms,offs=[],generation=0,authGeneration=0;
let restore=false,leader=false,heartbeat=0,voice=null,joining=false,muted=false,opening=false,sending=false;
let noteTimer=0,lastSeek=0,adPos=null,dragging=false;
let cast=null,casting=false,applyState=()=>{};
const note=(text,temp=false)=>{clearTimeout(noteTimer);$('note').textContent=text;$('note').hidden=!text;if(temp)noteTimer=setTimeout(()=>note(''),4000)};
const hhmm=t=>Math.floor(t/60)+':'+String(Math.floor(t%60)).padStart(2,'0');
const fail=()=>note('Не удалось выполнить действие. Проверьте связь и правила Firebase.');
const attempt=p=>Promise.resolve(p).catch(fail);
D.onValue(R('.info/serverTimeOffset'),s=>offset=s.val()||0);
const empty=()=>{
  $('screen').replaceChildren();const e=document.createElement('div');e.className='cinema-empty';e.textContent='Пока нет видео';$('screen').append(e);$('bar').hidden=$('cover').hidden=true;
};
function leaveVoice(){
  voice?.leave();voice=null;muted=false;$('voice').textContent='🎙 Войти в голос';$('mute').hidden=true;$('voice-sound').hidden=true;
}
function drawPinned(url){
  const valid=!!url&&!!parseVideo(url),a=$('pinned-url');
  $('pinned').hidden=!valid;a.textContent=valid?url:'';if(valid)a.href=url;else a.removeAttribute('href');
}
function drawVoice(data){
  const box=$('who');box.replaceChildren();
  for(const [uid,v] of Object.entries(normalizeVoiceRoster(data))){
    const row=document.createElement('div'),avatar=document.createElement('span'),name=document.createElement('span'),icon=document.createElement('span');
    row.className='cinema-voice-chip'+(v.speaking&&!v.muted?' speaking':'');avatar.className='cinema-voice-avatar';avatar.textContent=(v.name||'?').slice(0,1).toUpperCase();
    name.textContent=(v.name||'Участник')+(uid===me?' (вы)':'');
    icon.className='cinema-mic-state';icon.textContent=v.muted?'🔇':v.speaking?'🔊':'🎙';icon.title=v.muted?'Микрофон выключен':v.speaking?'Говорит':'Микрофон включён';
    row.append(avatar,name,icon);box.append(row);
  }
  if(!box.children.length)box.textContent='В голосе никого';
}
function closeRoom(clearHash=true){
  cast?.destroy();cast=null;casting=false;applyState=()=>{};$('cast-bar').hidden=true;
  cancelCircle();$('invite-dialog').close();$('invite-open').hidden=true;$('friend-search').value='';$('full').classList.remove('wide');generation++;offs.splice(0).forEach(off=>off());leaveVoice();player?.destroy();player=null;state=null;id='';shown='';adPos=null;$('ad-note').hidden=true;leader=false;restore=false;opening=false;
  $('room').hidden=true;$('lobby').hidden=false;$('leave').hidden=true;$('room-name').textContent='';$('chat').replaceChildren();$('friends').replaceChildren();$('text').value='';$('who').textContent='В голосе никого';
  empty();drawPinned('');if(clearHash&&location.hash)history.replaceState(null,'',location.pathname+location.search);
}
function publish(s){
  if(!id||!owner)return;state=s;
  attempt(D.update(R(`watch/${id}/state`),{playing:s.playing,pos:s.pos,length:player?.length()||0,at:D.serverTimestamp()}));
}
function tick(){
  if(casting){$('ad-note').hidden=true;return}
  if(!id||!player||!state||!player.ready()){$('ad-note').hidden=true;return}
  const ad=!!player.ad?.();$('ad-note').hidden=!ad;
  // Реклама: ничего не перематываем и не ставим на паузу, чтобы её можно было пропустить.
  if(ad){adPos??=targetTime(state,Date.now(),offset);return}
  if(adPos!==null){
    const pos=adPos;adPos=null;lastSeek=0;
    if(owner&&leader&&state.playing){player.seek(pos);heartbeat=Date.now();publish({...state,pos,at:Date.now()+offset});return}
  }
  $('sound').hidden=owner||!state.playing;
  const t=player.time(),length=player.length(),s=state;
  $('seek').max=length||1;if(!dragging){$('seek').value=Math.min(t,length||1);$('time').textContent=hhmm(t)+' / '+hhmm(length)}$('play').textContent=s.playing?'⏸':'▶';
  document.querySelectorAll('.adm').forEach(b=>b.disabled=false);$('seek').disabled=!owner;
  if(owner&&restore){restore=false;const pos=clampTime(s.pos,length);player.seek(pos);player.pause();publish({...s,playing:false,pos,at:Date.now()+offset});return}
  if(s.playing&&player.paused()&&atVideoEnd(t,length)&&atVideoEnd(targetTime(s,Date.now(),offset,length),length)){if(owner){leader=false;publish({...s,playing:false,pos:length,at:Date.now()+offset})}return}
  if(owner&&leader&&s.playing&&!player.paused()&&Date.now()-heartbeat>2000){heartbeat=Date.now();publish({...s,pos:clampTime(t,length),at:Date.now()+offset});return}
  const want=targetTime(s,Date.now(),offset,length);
  // VK сообщает время целыми секундами; частые перемотки вызывают рывки и повторную буферизацию.
  const limit=parseVideo(s.url)?.kind==='vk'?(s.playing?2.5:1.1):(s.playing?1:0.35);
  if(Math.abs(t-want)>limit&&Date.now()-lastSeek>2500){lastSeek=Date.now();player.seek(want)}
  if(s.playing&&player.paused())player.play();else if(!s.playing&&!player.paused())player.pause();
}
setInterval(tick,500);
function control(kind,v=0){
  if(!owner||!player?.ready()||player.ad?.()||!state)return;
  const playing=kind==='toggle'?!state.playing:state.playing,replay=kind==='toggle'&&playing&&atVideoEnd(player.time(),player.length()),pos=replay?0:clampTime(kind==='seek'?v:player.time(),player.length());
  restore=false;leader=playing;heartbeat=lastSeek=Date.now();
  if(kind==='seek')player.seek(pos);else if(playing){if(replay)player.seek(0);player.play()}else player.pause();
  publish({...state,pos,playing,at:Date.now()+offset});tick();
}
$('play').onclick=$('cover').onclick=()=>owner?control('toggle'):state?.playing&&player?.play();
$('back').onclick=()=>control('seek',player?.time()-10);
$('fwd').onclick=()=>control('seek',player?.time()+10);
$('seek').oninput=e=>{dragging=true;$('time').textContent=hhmm(Number(e.target.value))+' / '+hhmm(player?.length()||0)};
$('seek').onchange=e=>{dragging=false;control('seek',Number(e.target.value))};
$('seek').onblur=$('seek').onpointercancel=()=>{dragging=false};
document.addEventListener('keydown',e=>{
  if(!id||e.ctrlKey||e.metaKey||e.altKey||e.target.closest('input,select,textarea,button,summary,a'))return;
  const button={Space:'play',ArrowLeft:'back',ArrowRight:'fwd',KeyF:'fs'}[e.code];
  if(!button||(!owner&&button!=='fs'))return;
  e.preventDefault();$(button).click();
});
$('sound').onclick=()=>{const v=casting&&$('screen').querySelector('video.cast');if(v){v.muted=false;void v.play();return}if(state?.playing)player?.play();else note('Сначала продолжите просмотр вместе.')};
$('fs').onclick=async()=>{const el=$('full');if(document.fullscreenElement)return document.exitFullscreen();if(el.classList.contains('wide')||!el.requestFullscreen)return el.classList.toggle('wide');try{await el.requestFullscreen()}catch{el.classList.add('wide')}};
$('leave').onclick=()=>{if(owner)closeRoom();else location.assign('./')};
function drawRooms(){
  const list=$('list');list.replaceChildren();
  for(const [key,title] of Object.entries(rooms)){
    const b=document.createElement('button');b.className='cinema-room';b.textContent=title;b.onclick=()=>void open(key);list.append(b);
  }
  if(!list.children.length)list.textContent='Приглашения появятся здесь.';
}
async function open(room,ticket){
  if(opening||!me||! /^[\w-]{1,128}$/.test(room))return;
  opening=true;const authVersion=authGeneration;
  try{
    if(!owner){
      if(!ticket)throw Error();
      await D.set(R(`watch/${room}/members/${me}`),ticket);
    }
    if(authVersion!==authGeneration)return;
    closeRoom(false);id=room;const current=generation;restore=owner;
    $('lobby').hidden=true;$('room').hidden=false;$('admin').hidden=$('invite-open').hidden=!owner;$('leave').hidden=false;$('room-name').textContent=rooms[room]||'Комната';$('sound').hidden=owner;
    document.querySelectorAll('.adm').forEach(b=>{b.hidden=!owner;b.disabled=true});$('seek').disabled=true;note('');empty();
    offs.push(mountHall($('hall'),{D,db,auth,room,me,owner,
      resume:(url,version)=>{if(current===generation&&owner&&!restore&&state?.url===url&&state.at===version&&!state.playing&&player?.ready())control('toggle')},
      select:(url,pos)=>{leader=true;restore=false;heartbeat=Date.now();return D.set(R('watch/'+room+'/state'),{url,pos,playing:true,at:D.serverTimestamp()})}
    }));
    const lost=()=>{if(current===generation){closeRoom();note('Доступ в зал закрыт или потеряно соединение.')}};
    if(!owner)offs.push(D.onValue(R(`watch/${room}/members/${me}`),s=>{if(s.val()!==ticket)lost()},lost));
    offs.push(D.onValue(R(`watch/${room}/state`),s=>{
      if(current!==generation)return;
      state=s.val();applyState();
    },lost));
    applyState=()=>{
      const video=state?.url?parseVideo(state.url):null;
      drawPinned(state?.url||'');drawCast();
      if(casting)return;
      if(state?.url!==shown){
        shown=state?.url||'';player?.destroy();player=null;adPos=null;dragging=false;lastSeek=0;empty();
        if(owner)$('url').value=shown;
        if(video){player=mountPlayer($('screen'),video,note);$('bar').hidden=video.kind==='reddit';$('cover').hidden=video.kind!=='file'}
        else if(shown)note('Ссылка не поддерживается.');
      }
      tick();
    };
    void startCast(room,current);
    offs.push(D.onChildAdded(D.query(R(`watch/${room}/chat`),D.limitToLast(200)),s=>{
      if(current!==generation)return;
      const m=s.val(),d=document.createElement('div'),b=document.createElement('b'),t=document.createElement('span');
      d.className='cinema-message'+(m.uid===me?' mine':'');b.textContent=m.name;d.append(b);
      if(!renderCircle(m.text,d,D,db)){t.textContent=m.text;d.append(t)}
      $('chat').append(d);
      while($('chat').children.length>200)$('chat').firstElementChild.remove();$('chat').scrollTop=$('chat').scrollHeight;
    },lost));
    offs.push(D.onValue(R(`watch/${room}/voice`),s=>{
      drawVoice(s.val());
    },lost));
    if(owner){offs.push(D.onValue(R(`watchTickets/${room}`),s=>{members=Object.keys(s.val()||{});refreshInvites(room)},lost));void friends(room,current)}
    history.replaceState(null,'',location.pathname+location.search+'#'+room);
  }catch{note(owner?'Комната недоступна.':'Приглашение недействительно или доступ отозван.')}finally{opening=false}
}
const make=(tag,text='',cls='')=>{const n=document.createElement(tag);n.textContent=text;n.className=cls;if(tag==='button')n.type='button';return n};
// Трансляция: вместо своего плеера показываем поток ведущего.
function drawCast(){
  const can=owner&&!!navigator.mediaDevices?.getDisplayMedia;
  $('cast-bar').hidden=owner||!casting;
  $('cast-open').hidden=!can||casting;$('cast-start').hidden=!can;$('cast-volume').hidden=owner;
  $('cast-start').textContent=casting?'■ Остановить трансляцию':'2. Транслировать';
  let hint=$('cast-hint');
  if(!hint){hint=document.createElement('small');hint.id='cast-hint';$('cast-bar').append(hint)}
  hint.textContent=owner&&!can?'Трансляция доступна с компьютера (Chrome или Edge).':'';
}
function castStarted(){
  const old=$('screen').querySelector('video.cast');if(casting&&old)return old;
  casting=true;player?.destroy();player=null;shown='';adPos=null;
  const v=document.createElement('video');v.className='cast';v.autoplay=v.playsInline=true;v.muted=owner;
  v.volume=$('cast-volume').querySelector('input').value/100;
  if(owner){const t=document.createElement('div');t.className='cinema-empty';t.textContent='📡 Идёт трансляция. Управляйте видео в открытой вкладке.';$('screen').replaceChildren(t)}
  else $('screen').replaceChildren(v);
  $('bar').hidden=owner;$('cover').hidden=true;$('bar').classList.toggle('casting',!owner);drawCast();
  return v;
}
function castStopped(){casting=false;shown='';$('bar').classList.remove('casting');empty();applyState()}
async function startCast(room,current){
  // Ведущий с сайта смотрит вместе со всеми в общем плеере; поток принимают только зрители.
  if(owner)return;
  const t=(await F.getDoc(F.doc(fs,'config','turn')).catch(()=>null))?.data(),ice=[{urls:'stun:stun.l.google.com:19302'}];
  if(current!==generation)return;
  if(t?.urls?.length&&t.username&&t.credential)ice.push({urls:t.urls,username:t.username,credential:t.credential});
  cast=mountCast({D,db,room,me,owner,ice,onStart:castStarted,onStop:castStopped,fail:note});
}
$('cast-open').onclick=()=>{if(state?.url&&parseVideo(state.url))window.open(state.url,'_blank','noopener')};
$('cast-start').onclick=async()=>{
  if(!cast)return;
  if(cast.active())return cast.stop();
  note('');try{await cast.start()}catch(e){if(e.name!=='NotAllowedError')note('Не удалось начать трансляцию.')}
};
$('cast-volume').querySelector('input').oninput=e=>{const v=$('screen').querySelector('video.cast');if(v){v.volume=e.target.value/100;v.muted=false;void v.play()}};
function refreshInvites(){
  const box=$('friends'),known=new Set();
  box.querySelectorAll('[data-former]').forEach(r=>r.remove());
  box.querySelectorAll('[data-uid]').forEach(r=>{known.add(r.dataset.uid);r.draw()});
  for(const uid of members)if(!known.has(uid)){
    const row=make('div','','friend'),room=id;row.dataset.former='1';
    const off=make('button','Забрать доступ','cinema-danger');off.onclick=()=>attempt(changeInvite(D,db,room,uid,'',true,async()=>{}));
    row.append(make('span',uid),off);box.append(row);
  }
}
async function copyLink(message){
  const link=message.split('\n').pop();
  try{await navigator.clipboard.writeText(link)}catch{window.prompt('Скопируйте ссылку',link)}
}
async function friends(room,current){
  try{
    const q=await F.getDocs(F.query(F.collection(fs,'friendships'),F.where('users','array-contains',me)));
    for(const d of q.docs){
      if(d.data().status!=='accepted')continue;
      const u=d.data().users.find(x=>x!==me),n=await name(u);
      if(current!==generation)return;
      const row=make('div','','friend'),info=make('span',n),send=make('button','Отправить','cinema-primary'),link=make('button','Ссылка'),off=make('button','Забрать','cinema-danger');
      row.dataset.uid=u;row.dataset.name=n.toLowerCase();row.append(info,send,link,off);$('friends').append(row);
      let busy=false;
      row.draw=()=>{const has=members.includes(u);send.hidden=link.hidden=has;off.hidden=!has;info.textContent=n+(has?' ✓ приглашён':'')};
      const change=async(revoke,deliver,done)=>{
        if(busy)return;busy=true;send.disabled=link.disabled=off.disabled=true;
        try{await changeInvite(D,db,room,u,rooms[room]||'Комната',revoke,deliver);note(done,true)}
        catch{note('Не удалось изменить доступ. Проверьте подключение.')}
        finally{busy=false;send.disabled=link.disabled=off.disabled=false}
      };
      const toChat=text=>F.addDoc(F.collection(fs,'chats',d.id,'messages'),{from:me,text,at:F.serverTimestamp()});
      row.invite=()=>members.includes(u)?null:change(false,toChat,'Приглашение отправлено в личный чат.');
      send.onclick=row.invite;link.onclick=()=>change(false,copyLink,'Ссылка готова: она действует только для этого друга.');off.onclick=()=>change(true,toChat,'Доступ закрыт.');
      refreshInvites();
    }
    if(current===generation&&!$('friends').children.length)$('friends').append(make('p','Сначала добавьте друзей в чатах.'));
  }catch{fail()}
}
$('invite-open').onclick=()=>$('invite-dialog').showModal();
$('invite-close').onclick=()=>$('invite-dialog').close();
$('friend-search').oninput=e=>{const q=e.target.value.trim().toLowerCase();$('friends').querySelectorAll('[data-uid]').forEach(r=>r.hidden=!r.dataset.name.includes(q))};
$('invite-all').onclick=async()=>{
  const current=generation;$('invite-all').disabled=true;
  for(const row of $('friends').querySelectorAll('[data-uid]:not([hidden])')){if(current!==generation)break;await row.invite()}
  $('invite-all').disabled=false;
};
$('circle').onclick=async()=>{
  const room=id,current=generation;if(!room)return;
  const displayName=await name(me);if(current!==generation)return;
  void recordCircle({D,db,panel:$('rec'),preview:$('rec-preview'),fail:note,send:text=>D.push(R(`watch/${room}/chat`),{uid:me,name:displayName,text})});
};
$('rec-send').onclick=()=>stopCircle(false);
$('rec-cancel').onclick=()=>stopCircle(true);
$('create').onsubmit=async e=>{
  e.preventDefault();if(!owner||opening)return;
  opening=true;$('make').disabled=true;
  try{const key=D.push(R('watch')).key,title=$('rname').value.trim()||'Комната';await D.update(R(''),{[`watch/${key}`]:{owner:me,name:title,members:{[me]:true}},[`watchInvites/${me}/${key}`]:title});opening=false;await open(key)}
  catch{fail()}finally{opening=false;$('make').disabled=false}
};
$('load-form').onsubmit=e=>{e.preventDefault();if(!owner||!id)return;const url=$('url').value.trim();if(!parseVideo(url))return note('Вставьте поддерживаемую ссылку.');note('');leader=false;restore=false;attempt(D.set(R(`watch/${id}/state`),{url,playing:false,pos:0,at:D.serverTimestamp()}))};
mountLibrary({root:$('admin'),auth,note,play:url=>{
  if(!owner||!id)return;
  if(!parseVideo(url))return note('Этот адрес не подходит.');
  leader=false;restore=false;attempt(D.set(R(`watch/${id}/state`),{url,playing:false,pos:0,at:D.serverTimestamp()}));
}});
$('copy-pinned').onclick=()=>{if(state?.url&&parseVideo(state.url))attempt(navigator.clipboard.writeText(state.url).then(()=>note('Ссылка скопирована.',true)))};
$('chat-form').onsubmit=async e=>{
  e.preventDefault();const t=$('text').value.trim(),room=id;if(!t||!room||sending)return;
  sending=true;$('send').disabled=true;$('text').value='';
  try{await D.push(R(`watch/${room}/chat`),{uid:me,name:await name(me),text:t})}catch{if(id===room&&!$('text').value)$('text').value=t;note('Не удалось отправить сообщение.')}
  finally{sending=false;$('send').disabled=false}
};
$('voice').onclick=async()=>{
  if(voice)return leaveVoice();
  if(joining||!id)return;
  joining=true;$('voice').disabled=true;const room=id,current=generation;
  try{
    const t=(await F.getDoc(F.doc(fs,'config','turn')).catch(()=>null))?.data(),ice=[{urls:'stun:stun.l.google.com:19302'}];
    if(current!==generation)return;
    if(t?.urls?.length&&t.username&&t.credential)ice.push({urls:t.urls,username:t.username,credential:t.credential});
    const {joinVoice}=await import('./voice.js'),displayName=await name(me);if(current!==generation)return;const h=await joinVoice({D,db,room,me,name:displayName,ice,onClose:()=>{if(generation===current)leaveVoice()}});
    if(current!==generation){h.leave();return}
    voice=h;muted=false;$('mute').textContent='🎤';$('mute').hidden=false;$('voice-sound').hidden=false;$('voice').textContent='Выйти из голоса';
  }catch{if(current===generation)note('Не удалось войти: проверьте микрофон и правила.')}
  finally{joining=false;$('voice').disabled=false}
};
$('mute').onclick=()=>{muted=!muted;voice?.mute(muted);$('mute').textContent=muted?'🔇':'🎤';$('mute').setAttribute('aria-label',muted?'Включить микрофон':'Выключить микрофон')};
$('voice-sound').onclick=()=>voice?.resume();
const initialVolume=loadVoiceVolume();$('voice-volume').value=String(initialVolume);$('voice-volume-value').textContent=initialVolume+'%';
$('voice-volume').oninput=e=>{const v=saveVoiceVolume(Number(e.target.value));$('voice-volume-value').textContent=v+'%';voice?.setVolume(v)};
A.onAuthStateChanged(auth,async u=>{
  const current=++authGeneration;offRooms?.();closeRoom(false);me='';owner=false;rooms={};$('create').hidden=true;
  const allowed=await window.tcGate(u,async()=>{await A.signOut(auth);location.href='./'});
  if(!allowed||current!==authGeneration)return;
  if(!u){$('list').textContent='Войдите в аккаунт на сайте чатов.';return}
  me=u.uid;owner=u.email==='boxtimur003@gmail.com'&&u.emailVerified;$('create').hidden=!owner;
  const hash=location.hash.slice(1);
  if(!owner){
    const inv=parseInvite(inviteBase+hash);
    $('lobby').hidden=true;
    if(inv)void open(inv.room,inv.ticket);else note('Войти можно по личному приглашению ведущего в чате.');
    return;
  }
  offRooms=D.onValue(R('watchInvites/'+me),s=>{
    rooms=s.val()||{};drawRooms();
    if(!owner&&id&&!rooms[id]){closeRoom();note('Доступ в зал закрыт.')}
  },()=>{rooms={};drawRooms();if(id)closeRoom();note('Не удалось получить приглашения.')});
  if(hash)void open(hash.split('~')[0]);
});
window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()});
window.addEventListener('pagehide',()=>{offRooms?.();closeRoom(false)});

// Полный экран: панель прячется через 3,5 с, касание экрана возвращает её.
const box=$('full'),tap=document.createElement('div');
tap.className='tap';box.querySelector('.cinema-stage').append(tap);
let idleTimer=0;
const big=()=>document.fullscreenElement===box||box.classList.contains('wide');
function wake(){
  clearTimeout(idleTimer);box.classList.remove('idle');
  if(!big())return;
  idleTimer=setTimeout(()=>{
    // На паузе, во время перемотки и рекламы ничего не прячем и не перекрываем.
    if(dragging||player?.ad?.()||(!casting&&!state?.playing))return wake();
    box.classList.add('idle');
  },3500);
}
tap.onclick=wake;
for(const type of ['pointerdown','input','pointermove'])$('bar').addEventListener(type,wake);
document.addEventListener('keydown',wake);
new MutationObserver(()=>{if(box.classList.contains('wide')!==box.dataset.wide>'')
  {box.dataset.wide=box.classList.contains('wide')?'1':'';wake()}}).observe(box,{attributes:true,attributeFilter:['class']});
document.addEventListener('fullscreenchange',()=>{
  wake();
  try{if(document.fullscreenElement===box)screen.orientation.lock('landscape').catch(()=>{});else screen.orientation.unlock()}catch{}
});
