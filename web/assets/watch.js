const V='https://www.gstatic.com/firebasejs/13.5.0/firebase-';
const {initializeApp}=await import(V+'app.js'),A=await import(V+'auth.js'),D=await import(V+'database.js'),F=await import(V+'firestore.js');
const app=initializeApp({apiKey:'AIzaSyBrTeyaF7ldjd5h4Nq8DMGpJyL4YRd5ytw',authDomain:'launcher-timor.firebaseapp.com',projectId:'launcher-timor',appId:'1:660323428101:web:abca786794bf8dfb68f96c',databaseURL:'https://launcher-timor-default-rtdb.asia-southeast1.firebasedatabase.app'});
const auth=A.getAuth(app),db=D.getDatabase(app),fs=F.getFirestore(app);
const $=id=>document.getElementById(id),R=p=>D.ref(db,p);
const name=async u=>(await F.getDoc(F.doc(fs,'users',u))).data()?.name||'Гость';
let me,owner,id,player,state,offset=0,shown='';
D.onValue(R('.info/serverTimeOffset'),s=>offset=s.val()||0);
const script=src=>new Promise(ok=>{const s=document.createElement('script');s.src=src;s.onload=ok;document.head.append(s)});

async function makePlayer(url){
  const box=$('screen');box.innerHTML='';let m;
  if(m=url.match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|live\/|embed\/))([\w-]{11})/)){
    if(!window.YT)await new Promise(ok=>{window.onYouTubeIframeAPIReady=ok;script('https://www.youtube.com/iframe_api')});
    const el=document.createElement('div');box.append(el);
    const y=await new Promise(ok=>{const p=new YT.Player(el,{videoId:m[1],playerVars:{controls:0,rel:0,disablekb:1,fs:0,playsinline:1},events:{onReady:()=>ok(p)}})});
    return{ready:()=>true,length:()=>y.getDuration(),time:()=>y.getCurrentTime(),paused:()=>y.getPlayerState()!==1,play:()=>y.playVideo(),pause:()=>y.pauseVideo(),seek:t=>y.seekTo(t,true)};
  }
  const frame=src=>{const f=document.createElement('iframe');f.allow='autoplay; fullscreen';f.src=src;box.append(f);return f};
  if(m=url.match(/rutube\.ru\/(?:video|shorts|play\/embed)\/(?:private\/)?(\w+)/)){
    const f=frame('https://rutube.ru/play/embed/'+m[1]+(url.includes('?p=')?'?p='+new URL(url).searchParams.get('p'):''));
    let t=0,p=true,ok=false,len=0;
    onmessage=e=>{if(e.source!==f.contentWindow)return;const d=JSON.parse(e.data);ok=true;len=+d.data?.duration||len;if(d.type==='player:currentTime')t=+d.data.time;if(d.type==='player:changeState')p=d.data.state!=='playing'};
    const send=(type,data={})=>f.contentWindow.postMessage(JSON.stringify({type:'player:'+type,data}),'*');
    return{ready:()=>ok,length:()=>len,time:()=>t,paused:()=>p,play:()=>send('play'),pause:()=>send('pause'),seek:x=>send('setCurrentTime',{time:x})};
  }
  if(m=url.match(/reddit\.com(\/r\/\w+\/comments\/[\w/%-]+)/)){frame('https://embed.reddit.com'+m[1]);return null}
  if(/^https:\/\/\S+\.(mp4|webm)(\?\S*)?$/i.test(url)){
    const v=document.createElement('video');v.controls=v.playsInline=true;v.src=url;box.append(v);
    return{ready:()=>v.readyState>0,length:()=>v.duration||0,time:()=>v.currentTime,paused:()=>v.paused,play:()=>v.play().catch(()=>{}),pause:()=>v.pause(),seek:x=>v.currentTime=x};
  }
  box.textContent='Эта ссылка не поддерживается';return null;
}
// админ сначала возвращается на сохранённое место, потом публикует; остальные подстраиваются
let synced='',members=[],roomName='Комната';
const hhmm=t=>Math.floor(t/60)+':'+String(Math.floor(t%60)).padStart(2,'0');
function tick(){
  if(!id||!player||!state||!player.ready())return;
  const t=player.time()||0,len=player.length()||0;
  $('seek').max=len||1;$('seek').value=t;$('time').textContent=hhmm(t)+' / '+hhmm(len);$('play').textContent=player.paused()?'▶':'⏸';
  if(owner){
    if(synced!==state.url){synced=state.url;player.seek(state.pos);player.pause();return}
    return D.update(R(`watch/${id}/state`),{playing:!player.paused(),pos:t,at:D.serverTimestamp()});
  }
  const want=state.pos+(state.playing?Math.max(0,Date.now()+offset-state.at)/1000:0);
  if(Math.abs(t-want)>(state.playing?1:0.3))player.seek(want);
  if(state.playing===player.paused())state.playing?player.play():player.pause();
}
setInterval(tick,500);
const act=f=>{if(!player)return;f(player);setTimeout(tick,150)};
const toggle=()=>owner&&act(p=>p.paused()?p.play():p.pause());
$('play').onclick=$('cover').onclick=toggle;
$('back').onclick=()=>act(p=>p.seek(Math.max(0,p.time()-10)));
$('fwd').onclick=()=>act(p=>p.seek(p.time()+10));
$('seek').oninput=e=>act(p=>p.seek(+e.target.value));
$('sound').onclick=()=>act(p=>p.play());
$('fs').onclick=()=>$('full').requestFullscreen?.();

async function open(room){
  if(!owner)await D.set(R(`watch/${room}/members/${me}`),true);
  id=room;$('lobby').hidden=true;$('room').hidden=false;$('admin').hidden=!owner;
  document.querySelectorAll('.adm').forEach(b=>b.hidden=!owner);$('seek').disabled=!owner;$('sound').hidden=owner;
  $('cover').hidden=false;
  D.onValue(R(`watch/${id}/state`),async s=>{
    state=s.val();if(!state)return;
    if(state.url!==shown){const url=shown=state.url;player=null;const p=await makePlayer(url);if(url===shown){player=p;$('cover').hidden=!p}}
    else if(!owner)tick();
  });
  D.onChildAdded(R(`watch/${id}/chat`),s=>{const c=s.val(),d=document.createElement('div');d.textContent=c.name+': '+c.text;$('chat').append(d);$('chat').scrollTop=1e9});
  D.onValue(R(`watch/${id}/voice`),s=>{const n=Object.values(s.val()||{}).map(v=>v.name);$('who').textContent=n.length?'В голосе: '+n.join(', '):'В голосе никого'});
  if(owner){D.onValue(R(`watch/${id}/members`),s=>{members=Object.keys(s.val()||{});$('friends').querySelectorAll('button').forEach(b=>b.draw())});friends()}
}
async function friends(){
  const q=await F.getDocs(F.query(F.collection(fs,'friendships'),F.where('users','array-contains',me)));
  for(const d of q.docs){
    const u=d.data().users.find(x=>x!==me),b=document.createElement('button'),n=await name(u);
    $('friends').append(b,' ');
    b.draw=()=>{const has=members.includes(u);b.textContent=(has?'✕ Забрать: ':'+ Доступ: ')+n;b.style.background=has?'#c0475a':''};
    b.draw();
    b.onclick=()=>{const has=members.includes(u);D.update(D.ref(db),{[`watchInvites/${u}/${id}`]:has?null:roomName,[`watch/${id}/members/${u}`]:has?null:true})};
  }
}
$('make').onclick=async()=>{const r=D.push(R('watch'));roomName=$('rname').value||'Комната';await D.set(r,{owner:me,name:roomName,members:{[me]:true}});await D.set(R(`watchInvites/${me}/${r.key}`),roomName);open(r.key)};
$('load').onclick=()=>D.set(R(`watch/${id}/state`),{url:$('url').value.trim(),playing:false,pos:0,at:D.serverTimestamp()});
$('link').onclick=()=>navigator.clipboard.writeText(location.origin+location.pathname+'#'+id);
$('text').onkeydown=async e=>{const t=e.target.value.trim();if(e.key!=='Enter'||!t)return;e.target.value='';await D.push(R(`watch/${id}/chat`),{uid:me,name:await name(me),text:t})};
A.onAuthStateChanged(auth,async u=>{
  const allowed=await window.tcGate(u,async()=>{await A.signOut(auth);location.href='./'});
  if(!allowed||!u||me||auth.currentUser?.uid!==u.uid)return;me=u.uid;
  owner=u.email==='boxtimur003@gmail.com'&&u.emailVerified;$('create').hidden=!owner;$('list').textContent='Приглашения появятся здесь.';
  if(location.hash)open(location.hash.slice(1)).catch(()=>$('list').textContent='Комната недоступна.');
  // список залов; если доступ в открытый зал забрали, перезагружаемся в лобби
  D.onValue(R('watchInvites/'+me),s=>{
    const rooms=s.val()||{};
    if(!owner&&id&&!rooms[id]){location.hash='';location.reload();return}
    $('list').textContent=Object.keys(rooms).length?'':'Приглашения появятся здесь.';
    for(const [key,title] of Object.entries(rooms)){const b=document.createElement('button');b.textContent='Войти: '+title;b.onclick=()=>{roomName=title;open(key)};$('list').append(b,' ')}
  });
});

let voice=null,joining=false,muted=false;
$('voice').onclick=async()=>{
  if(voice){voice.leave();voice=null;$('voice').textContent='🎙 Войти в голос';$('mute').hidden=true;return}
  if(joining)return;joining=true;
  try{
    const t=(await F.getDoc(F.doc(fs,'config','turn')).catch(()=>null))?.data();
    const ice=[{urls:'stun:stun.l.google.com:19302'}];
    if(t?.urls?.length&&t.username&&t.credential)ice.push({urls:t.urls,username:t.username,credential:t.credential});
    const {joinVoice}=await import('./voice.js');
    voice=await joinVoice({D,db,room:id,me,name:await name(me),ice});
    muted=false;$('mute').textContent='🎤';$('mute').hidden=false;$('voice').textContent='Выйти из голоса';
  }catch{$('who').textContent='Не удалось войти: проверьте микрофон и правила.'}
  joining=false;
};
$('mute').onclick=()=>{muted=!muted;voice?.mute(muted);$('mute').textContent=muted?'🔇':'🎤'};
