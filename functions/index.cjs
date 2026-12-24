'use strict';
const {onCall,HttpsError}=require('firebase-functions/v2/https');
const {initializeApp}=require('firebase-admin/app');
const {getAuth}=require('firebase-admin/auth');
const {getFirestore,FieldValue}=require('firebase-admin/firestore');
const {getDatabase}=require('firebase-admin/database');
const {OWNER,isOwner,isWorker,validUid,validateDelete}=require('./account-policy.cjs');

initializeApp({projectId:'launcher-timor',databaseURL:'https://launcher-timor-default-rtdb.asia-southeast1.firebasedatabase.app'});
const auth=getAuth(),fs=getFirestore(),db=getDatabase();
const denied=()=>new HttpsError('permission-denied','Требуется подтверждённый аккаунт владельца.');
async function owner(request){
  if(!request.auth||!isOwner({email:request.auth.token.email,emailVerified:request.auth.token.email_verified}))throw denied();
  const u=await auth.getUser(request.auth.uid).catch(()=>null);
  if(!isOwner(u))throw denied();
  return u;
}
async function list(actor,pageToken) {
  if(pageToken!==undefined&&pageToken!==null&&(typeof pageToken!=='string'||pageToken.length>4096))throw new HttpsError('invalid-argument','Некорректная страница.');
  const page=await auth.listUsers(100,pageToken||undefined);
  const users=page.users.filter(u=>!isWorker(u));
  const profiles=users.length?await fs.getAll(...users.map(u=>fs.doc('users/'+u.uid))):[];
  return {accounts:users.map((u,i)=>({
    uid:u.uid,email:u.email||'',name:profiles[i]?.get('name')||u.displayName||'',
    verified:u.emailVerified,disabled:u.disabled,registered:u.metadata.creationTime||'',lastSignIn:u.metadata.lastSignInTime||'',
    protected:u.uid===actor.uid||u.email?.toLowerCase()===OWNER,
    provider:u.providerData.map(p=>p.providerId).join(', ')||'anonymous',
  })),nextPageToken:page.pageToken||null};
}
async function remove(actor,data){
  if(!validUid(data.uid)||data.confirmUid!==data.uid)throw new HttpsError('invalid-argument','Не подтверждён UID аккаунта.');
  const target=await auth.getUser(data.uid).catch(e=>{
    if(e.code==='auth/user-not-found')throw new HttpsError('not-found','Аккаунт уже удалён. Обновите список.');
    throw e;
  });
  const invalid=validateDelete(actor,target,data.confirmUid);
  if(invalid)throw new HttpsError(invalid,'Нельзя удалить аккаунт владельца или неподтверждённую запись.');
  const uid=target.uid;
  // Сначала блокируем доступ по уже выданным ID-токенам в ОБЕИХ базах.
  await Promise.all([
    fs.doc('deletedAccounts/'+uid).set({at:FieldValue.serverTimestamp(),by:actor.uid}),
    db.ref('deletedAccounts/'+uid).set(true),
  ]);
  // Удаляем данные профиля, но сохраняем историю разговоров других участников.
  await fs.runTransaction(async tx=>{
    const userRef=fs.doc('users/'+uid),profile=await tx.get(userRef),lower=profile.get('lower');
    let nickRef, nick;
    if(typeof lower==='string'&&/^[a-z0-9_]{3,16}$/.test(lower)){
      nickRef=fs.doc('usernames/'+lower);nick=await tx.get(nickRef);
    }
    if(nickRef&&nick?.get('uid')===uid)tx.delete(nickRef);
    tx.delete(userRef);tx.delete(fs.doc('gateOk/'+uid));
  });
  const invites=(await db.ref('watchInvites/'+uid).get()).val()||{};
  const cleanup={[`watchInvites/${uid}`]:null,[`gate/ok/${uid}`]:null,[`status/${uid}`]:null,[`lastActive/${uid}`]:null,[`diag/${uid}`]:null,[`diagAsk/${uid}`]:null,[`diagSessions/${uid}`]:null,[`diagAskSessions/${uid}`]:null,[`allow/${uid}`]:null,[`owner/titles/${uid}`]:null};
  const tickets=(await db.ref('watchTickets').get()).val()||{};
  for(const [room,entries] of Object.entries(tickets)){
    if(validUid(room)&&Object.hasOwn(entries,uid)){
      cleanup[`watchTickets/${room}/${uid}`]=null;
      cleanup[`watch/${room}/requests/${uid}`]=null;
      invites[room]=true;
    }
  }
  for(const room of Object.keys(invites)){
    if(!validUid(room))continue;
    cleanup[`watch/${room}/members/${uid}`]=null;
    cleanup[`watch/${room}/voice/${uid}`]=null;
    cleanup[`watch/${room}/sig/${uid}`]=null;
  }
  await db.ref().update(cleanup);
  await auth.revokeRefreshTokens(uid);
  // Последнее действие — полное удаление учётной записи Firebase Authentication.
  await auth.deleteUser(uid);
  return {deleted:true,uid};
}
const accounts=async request=>{
  const actor=await owner(request),data=request.data;
  if(!data||typeof data!=='object')throw new HttpsError('invalid-argument','Некорректный запрос.');
  if(data.action==='list')return list(actor,data.pageToken);
  if(data.action==='delete')return remove(actor,data);
  throw new HttpsError('invalid-argument','Неизвестное действие.');
};
exports.manageAccounts=onCall({region:'europe-west1',timeoutSeconds:60,maxInstances:3,cors:true},accounts);
// Only the confirmed owner can spend the provider quota.
const search=async request=>{
  await owner(request);
  const {source,q,album}=request.data||{};
  if(!['vk','youtube'].includes(source)||typeof q!=='string'||q.length>2048||(!album&&q.trim().length<2))throw new HttpsError('invalid-argument','Проверьте запрос.');
  if(album&&(source!=='vk'||!Array.isArray(album)||album.length!==2||!/^-?\d+$/.test(album[0])||!/^\d+$/.test(album[1])))throw new HttpsError('invalid-argument','Проверьте плейлист.');
  const key=source==='vk'?process.env.CINEMA_VK_TOKEN:process.env.CINEMA_YOUTUBE_KEY;
  if(!key)throw new HttpsError('failed-precondition','Поиск не настроен.');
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
  }catch{throw new HttpsError('unavailable','Сервис видео недоступен.')}
};
exports.cinemaSearch=onCall({region:'us-central1',timeoutSeconds:25,maxInstances:3},search);

if(require.main===module){
  const {start}=require('./worker.cjs');
  start(db,auth,{search,accounts});
}
