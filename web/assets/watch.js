import {changeInvite,parseInvite,inviteBase} from './invites.js';
import {mountHall} from './hall.js?v=29';
import {parseVideo,mountPlayer,targetTime,clampTime,atVideoEnd} from './cinema-core.js';
import {loadVoiceVolume,saveVoiceVolume,normalizeVoiceRoster} from './voice.js';
const V='https://www.gstatic.com/firebasejs/13.5.0/firebase-';
const {initializeApp}=await import(V+'app.js'),A=await import(V+'auth.js'),D=await import(V+'database.js'),F=await import(V+'firestore.js');
const app=initializeApp({apiKey:'AIzaSyBrTeyaF7ldjd5h4Nq8DMGpJyL4YRd5ytw',authDomain:'launcher-timor.firebaseapp.com',projectId:'launcher-timor',appId:'1:660323428101:web:abca786794bf8dfb68f96c',databaseURL:'https://launcher-timor-default-rtdb.asia-southeast1.firebasedatabase.app'});
const auth=A.getAuth(app),db=D.getDatabase(app),fs=F.getFirestore(app);
const $=id=>document.getElementById(id),R=p=>D.ref(db,p);
const name=async u=>(await F.getDoc(F.doc(fs,'users',u)).catch(()=>null))?.data()?.name||'Гость';
let me='',owner=false,id='',player=null,state=null,offset=0,shown='',rooms={},members=[],offRooms,offs=[],generation=0,authGeneration=0;
let restore=false,leader=false,heartbeat=0,voice=null,joining=false,muted=false,opening=false,sending=false;
const note=text=>{$('note').textContent=text;$('note').hidden=!text};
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
  $('full').classList.remove('wide');generation++;offs.splice(0).forEach(off=>off());leaveVoice();player?.destroy();player=null;state=null;id='';shown='';leader=false;restore=false;opening=false;
  $('room').hidden=true;$('lobby').hidden=false;$('leave').hidden=true;$('room-name').textContent='';$('chat').replaceChildren();$('friends').replaceChildren();$('text').value='';$('who').textContent='В голосе никого';
  empty();drawPinned('');if(clearHash&&location.hash)history.replaceState(null,'',location.pathname+location.search);
}
function publish(s){
  if(!id||!owner)return;state=s;
  attempt(D.update(R(`watch/${id}/state`),{playing:s.playing,pos:s.pos,length:player?.length()||0,at:D.serverTimestamp()}));
}
function tick(){
  if(!id||!player||!state||!player.ready())return;
  $('sound').hidden=owner||!state.playing;
  const t=player.time(),length=player.length(),s=state;
  $('seek').max=length||1;$('seek').value=Math.min(t,length||1);$('time').textContent=hhmm(t)+' / '+hhmm(length);$('play').textContent=s.playing?'⏸':'▶';
  document.querySelectorAll('.adm').forEach(b=>b.disabled=false);$('seek').disabled=!owner;
  if(owner&&restore){restore=false;const pos=clampTime(s.pos,length);player.seek(pos);player.pause();publish({...s,playing:false,pos,at:Date.now()+offset});return}
  if(s.playing&&player.paused()&&atVideoEnd(t,length)&&atVideoEnd(targetTime(s,Date.now(),offset,length),length)){if(owner){leader=false;publish({...s,playing:false,pos:length,at:Date.now()+offset})}return}
  if(owner&&leader&&s.playing&&!player.paused()&&Date.now()-heartbeat>2000){heartbeat=Date.now();publish({...s,pos:clampTime(t,length),at:Date.now()+offset});return}
  const want=targetTime(s,Date.now(),offset,length);
  if(Math.abs(t-want)>(s.playing?1:0.35))player.seek(want);
  if(s.playing&&player.paused())player.play();else if(!s.playing&&!player.paused())player.pause();
}
setInterval(tick,500);
function control(kind,v=0){
  if(!owner||!player?.ready()||!state)return;
  const playing=kind==='toggle'?!state.playing:state.playing,replay=kind==='toggle'&&playing&&atVideoEnd(player.time(),player.length()),pos=replay?0:clampTime(kind==='seek'?v:player.time(),player.length());
  restore=false;leader=playing;heartbeat=Date.now();
  if(kind==='seek')player.seek(pos);else if(playing){if(replay)player.seek(0);player.play()}else player.pause();
  publish({...state,pos,playing,at:Date.now()+offset});tick();
}
$('play').onclick=$('cover').onclick=()=>owner?control('toggle'):state?.playing&&player?.play();
$('back').onclick=()=>control('seek',player?.time()-10);
$('fwd').onclick=()=>control('seek',player?.time()+10);
$('seek').oninput=e=>control('seek',Number(e.target.value));
$('sound').onclick=()=>{if(state?.playing)player?.play();else note('Сначала продолжите просмотр вместе.')};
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
    $('lobby').hidden=true;$('room').hidden=false;$('admin').hidden=!owner;$('leave').hidden=false;$('room-name').textContent=rooms[room]||'Комната';$('sound').hidden=owner;
    document.querySelectorAll('.adm').forEach(b=>{b.hidden=!owner;b.disabled=true});$('seek').disabled=true;note('');empty();
    offs.push(mountHall($('hall'),{D,db,auth,room,me,owner,
      resume:(url,version)=>{if(current===generation&&owner&&!restore&&state?.url===url&&state.at===version&&!state.playing&&player?.ready())control('toggle')},
      select:(url,pos)=>{leader=true;restore=false;heartbeat=Date.now();return D.set(R('watch/'+room+'/state'),{url,pos,playing:true,at:D.serverTimestamp()})}
    }));
    const lost=()=>{if(current===generation){closeRoom();note('Доступ в зал закрыт или потеряно соединение.')}};
    if(!owner)offs.push(D.onValue(R(`watch/${room}/members/${me}`),s=>{if(s.val()!==ticket)lost()},lost));
    offs.push(D.onValue(R(`watch/${room}/state`),s=>{
      if(current!==generation)return;
      state=s.val();const video=state?.url?parseVideo(state.url):null;
      drawPinned(state?.url||'');
      if(state?.url!==shown){
        shown=state?.url||'';player?.destroy();player=null;empty();
        if(owner)$('url').value=shown;
        if(video){player=mountPlayer($('screen'),video,note);$('bar').hidden=$('cover').hidden=video.kind==='reddit'}
        else if(shown)note('Ссылка не поддерживается.');
      }
      tick();
    },lost));
    offs.push(D.onChildAdded(D.query(R(`watch/${room}/chat`),D.limitToLast(200)),s=>{
      if(current!==generation)return;
      const m=s.val(),d=document.createElement('div'),b=document.createElement('b'),t=document.createElement('span');
      d.className='cinema-message';b.textContent=m.name;t.textContent=m.text;d.append(b,t);$('chat').append(d);
      while($('chat').children.length>200)$('chat').firstElementChild.remove();$('chat').scrollTop=$('chat').scrollHeight;
    },lost));
    offs.push(D.onValue(R(`watch/${room}/voice`),s=>{
      drawVoice(s.val());
    },lost));
    if(owner){offs.push(D.onValue(R(`watchTickets/${room}`),s=>{members=Object.keys(s.val()||{});refreshInvites(room)},lost));void friends(room,current)}
    history.replaceState(null,'',location.pathname+location.search+'#'+room);
  }catch{note(owner?'Комната недоступна.':'Приглашение недействительно или доступ отозван.')}finally{opening=false}
}
function refreshInvites(room){
  const box=$('friends');
  box.querySelectorAll('[data-former]').forEach(b=>b.remove());
  const known=new Set();
  box.querySelectorAll('button').forEach(b=>{known.add(b.dataset.uid);b.draw?.()});
  for(const uid of members){
    if(known.has(uid))continue;
    const b=document.createElement('button');b.dataset.former='1';b.className='cinema-danger';
    b.textContent='Закрыть доступ · '+uid;
    b.onclick=()=>attempt(changeInvite(D,db,room,uid,'',true,async()=>{}));
    box.append(b);
  }
}
async function friends(room,current){
  try{
    const q=await F.getDocs(F.query(F.collection(fs,'friendships'),F.where('users','array-contains',me)));
    for(const d of q.docs){
      if(d.data().status!=='accepted')continue;
      const u=d.data().users.find(x=>x!==me),n=await name(u);
      if(current!==generation)return;
      const b=document.createElement('button');b.dataset.uid=u;$('friends').append(b);
      b.draw=()=>{const has=members.includes(u);b.textContent=(has?'Забрать: ':'Пригласить: ')+n;b.className=has?'cinema-danger':'cinema-btn'};
      refreshInvites(room);b.onclick=async()=>{
        b.disabled=true;
        const revoke=members.includes(u);
        try{
          await changeInvite(D,db,room,u,rooms[room]||'Комната',revoke,text=>F.addDoc(F.collection(fs,'chats',d.id,'messages'),{from:me,text,at:F.serverTimestamp()}));
          note(revoke?'Доступ закрыт.':'Приглашение отправлено в личный чат.');
        }catch{note('Не удалось изменить доступ. Проверьте подключение.')}finally{b.disabled=false}
      };
    }
  }catch{fail()}
}
$('create').onsubmit=async e=>{
  e.preventDefault();if(!owner||opening)return;
  opening=true;$('make').disabled=true;
  try{const key=D.push(R('watch')).key,title=$('rname').value.trim()||'Комната';await D.update(R(''),{[`watch/${key}`]:{owner:me,name:title,members:{[me]:true}},[`watchInvites/${me}/${key}`]:title});opening=false;await open(key)}
  catch{fail()}finally{opening=false;$('make').disabled=false}
};
$('load-form').onsubmit=e=>{e.preventDefault();if(!owner||!id)return;const url=$('url').value.trim();if(!parseVideo(url))return note('Вставьте поддерживаемую ссылку.');note('');leader=false;restore=false;attempt(D.set(R(`watch/${id}/state`),{url,playing:false,pos:0,at:D.serverTimestamp()}))};
$('copy-pinned').onclick=()=>{if(state?.url&&parseVideo(state.url))attempt(navigator.clipboard.writeText(state.url).then(()=>note('Ссылка скопирована.')))};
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
