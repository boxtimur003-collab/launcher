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
    const y=await new Promise(ok=>{const p=new YT.Player(el,{videoId:m[1],events:{onReady:()=>ok(p)}})});
    return{time:()=>y.getCurrentTime(),paused:()=>y.getPlayerState()!==1,play:()=>y.playVideo(),pause:()=>y.pauseVideo(),seek:t=>y.seekTo(t,true)};
  }
  const frame=src=>{const f=document.createElement('iframe');f.allow='autoplay; fullscreen';f.src=src;box.append(f);return f};
  if(m=url.match(/rutube\.ru\/(?:video|shorts|play\/embed)\/(?:private\/)?(\w+)/)){
    const f=frame('https://rutube.ru/play/embed/'+m[1]+(url.includes('?p=')?'?p='+new URL(url).searchParams.get('p'):''));
    let t=0,p=true;
    onmessage=e=>{if(e.source!==f.contentWindow)return;const d=JSON.parse(e.data);if(d.type==='player:currentTime')t=+d.data.time;if(d.type==='player:changeState')p=d.data.state!=='playing'};
    const send=(type,data={})=>f.contentWindow.postMessage(JSON.stringify({type:'player:'+type,data}),'*');
    return{time:()=>t,paused:()=>p,play:()=>send('play'),pause:()=>send('pause'),seek:x=>send('setCurrentTime',{time:x})};
  }
  if(m=url.match(/reddit\.com(\/r\/\w+\/comments\/[\w/%-]+)/)){frame('https://embed.reddit.com'+m[1]);return null}
  if(/^https:\/\/\S+\.(mp4|webm)(\?\S*)?$/i.test(url)){
    const v=document.createElement('video');v.controls=v.playsInline=true;v.src=url;box.append(v);
    return{time:()=>v.currentTime,paused:()=>v.paused,play:()=>v.play().catch(()=>{}),pause:()=>v.pause(),seek:x=>v.currentTime=x};
  }
  box.textContent='Эта ссылка не поддерживается';return null;
}
// админ раз в секунду публикует своё состояние, остальные подстраиваются под него
setInterval(()=>{
  if(!id||!player||!state)return;
  if(owner)return D.update(R(`watch/${id}/state`),{playing:!player.paused(),pos:player.time()||0,at:D.serverTimestamp()});
  const want=state.pos+(state.playing?Math.max(0,Date.now()+offset-state.at)/1000:0);
  if(Math.abs(player.time()-want)>2)player.seek(want);
  if(state.playing===player.paused())state.playing?player.play():player.pause();
},1000);

async function open(room){
  id=room;
  if(!owner)await D.set(R(`watch/${id}/members/${me}`),true);
  $('lobby').hidden=true;$('room').hidden=false;$('admin').hidden=!owner;
  D.onValue(R(`watch/${id}/state`),async s=>{state=s.val();if(state&&state.url!==shown){shown=state.url;player=null;player=await makePlayer(shown)}});
  D.onChildAdded(R(`watch/${id}/chat`),s=>{const c=s.val(),d=document.createElement('div');d.textContent=c.name+': '+c.text;$('chat').append(d);$('chat').scrollTop=1e9});
  if(owner)friends();
}
async function friends(){
  const q=await F.getDocs(F.query(F.collection(fs,'friendships'),F.where('users','array-contains',me)));
  for(const d of q.docs){
    const u=d.data().users.find(x=>x!==me),b=document.createElement('button'),n=await name(u);
    $('friends').append(b,' ');
    D.onValue(R('status/'+u),s=>{b.disabled=!s.exists();b.textContent=(s.exists()?'Пригласить ':'Не в сети: ')+n},()=>{b.textContent=n});
    b.onclick=async()=>{await D.set(R(`watchInvites/${u}/${id}`),$('rname').value||'Комната');b.textContent='Приглашён: '+n};
  }
}
$('make').onclick=async()=>{const r=D.push(R('watch'));await D.set(r,{owner:me,name:$('rname').value||'Комната',members:{[me]:true}});open(r.key)};
$('load').onclick=()=>D.set(R(`watch/${id}/state`),{url:$('url').value.trim(),playing:false,pos:0,at:D.serverTimestamp()});
$('link').onclick=()=>navigator.clipboard.writeText(location.origin+location.pathname+'#'+id);
$('text').onkeydown=async e=>{const t=e.target.value.trim();if(e.key!=='Enter'||!t)return;e.target.value='';await D.push(R(`watch/${id}/chat`),{uid:me,name:await name(me),text:t})};
A.onAuthStateChanged(auth,u=>{
  window.tcGate?.(u);if(!u||me)return;me=u.uid;
  owner=u.email==='boxtimur003@gmail.com'&&u.emailVerified;$('create').hidden=!owner;$('list').textContent='Приглашения появятся здесь.';
  if(location.hash)open(location.hash.slice(1)).catch(()=>$('list').textContent='Комната недоступна.');
  D.onChildAdded(R('watchInvites/'+me),s=>{const b=document.createElement('button');b.textContent='Войти: '+s.val();b.onclick=()=>open(s.key);$('list').append(document.createElement('br'),b)});
});
