export const inviteBase='https://timurcall.web.app/watch.html#';
export function parseInvite(text){
  if(typeof text!=='string')return null;
  const link=text.split('\n').pop();
  if(!link.startsWith(inviteBase))return null;
  const m=link.slice(inviteBase.length).match(/^([A-Za-z0-9_-]{1,128})~([a-f0-9]{32})$/);
  return m?{room:m[1],ticket:m[2],link}:null;
}
export async function changeInvite(D,db,room,uid,title,revoke,send){
  const key='watchTickets/'+room+'/'+uid;
  const ticket=revoke?null:Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('');
  const base='watch/'+room+'/';
  await D.update(D.ref(db),{[key]:ticket,[base+'members/'+uid]:null,[base+'voice/'+uid]:null,[base+'sig/'+uid]:null,[base+'requests/'+uid]:null,['watchInvites/'+uid+'/'+room]:null});
  if(revoke)return;
  try{await send('🎬 Приглашение в кинозал «'+String(title).slice(0,40)+'»\n'+inviteBase+room+'~'+ticket)}
  catch(e){await D.runTransaction(D.ref(db,key),v=>v===ticket?null:undefined);throw e}
}
