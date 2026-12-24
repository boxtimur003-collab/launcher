export const inviteBase='https://timurcall.web.app/watch.html#';
export function parseInvite(text){
  if(typeof text!=='string')return null;
  const link=text.split('\n').pop();
  if(!link.startsWith(inviteBase))return null;
  const m=link.slice(inviteBase.length).match(/^([A-Za-z0-9_-]{1,128})~([a-f0-9]{32})$/);
  return m?{room:m[1],ticket:m[2],link}:null;
}
// Grant and revoke are atomic, bound to the recipient UID; chat links are optional notifications.
export async function changeInvite(D,db,room,uid,title,revoke,send){
  const key='watchTickets/'+room+'/'+uid;
  const ticket=revoke?null:Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('');
  const base='watch/'+room+'/';
  await D.update(D.ref(db),{[key]:ticket,[base+'members/'+uid]:ticket,[base+'voice/'+uid]:null,[base+'sig/'+uid]:null,[base+'castSig/'+uid]:null,[base+'requests/'+uid]:null,['watchInvites/'+uid+'/'+room]:revoke?null:String(title).slice(0,40)});
  if(revoke)return true;
  // Access is durable even if sending the optional chat notification fails.
  try{await send('🎬 Приглашение в кинозал «'+String(title).slice(0,40)+'»\n'+inviteBase+room+'~'+ticket);return true}catch{return false}
}
export async function deleteRoom(D,db,room,ownerUid){
  const snapshot=await D.get(D.ref(db,'watchTickets/'+room));
  const updates={['watch/'+room]:null,['watchTickets/'+room]:null,['watchInvites/'+ownerUid+'/'+room]:null};
  for(const uid of Object.keys(snapshot.val()||{}))updates['watchInvites/'+uid+'/'+room]=null;
  await D.update(D.ref(db),updates);
}

export async function renameRoom(D,db,room,ownerUid,title){
  const name=String(title).trim().slice(0,40);if(!name)throw Error('Введите название зала.');
  const snapshot=await D.get(D.ref(db,'watchTickets/'+room));
  const updates={['watch/'+room+'/name']:name,['watchInvites/'+ownerUid+'/'+room]:name};
  for(const uid of Object.keys(snapshot.val()||{}))updates['watchInvites/'+uid+'/'+room]=name;
  await D.update(D.ref(db),updates);
}
