/** Server-only identity and access policy; no UID, owner code, or membership supplied by the browser. */
const UID=/^[A-Za-z0-9_-]{1,128}$/;
const CHAT=/^[A-Za-z0-9_-]{1,257}$/;
export class MediaError extends Error {
  constructor(status, message){super(message);this.status=status}
}
export function normalizeScope(value){
  if(!value||typeof value!=='object'||Array.isArray(value))return null;
  const keys=Object.keys(value).sort().join(',');
  if(keys==='chatId,type'&&value.type==='dm'&&typeof value.chatId==='string'&&CHAT.test(value.chatId))return {type:'dm',chatId:value.chatId};
  if(keys==='channelId,groupId,type'&&value.type==='group'&&typeof value.groupId==='string'&&typeof value.channelId==='string'&&UID.test(value.groupId)&&UID.test(value.channelId))return {type:'group',groupId:value.groupId,channelId:value.channelId};
  return null;
}
const deny=()=>new MediaError(403,'Нет доступа к этому чату.');
const unavailable=()=>new MediaError(503,'Сервер не смог проверить аккаунт или права доступа. Файл не отправлен.');
const badIdentity=()=>new MediaError(401,'Войдите в аккаунт заново.');
const owner=(u)=>u.email_verified===true&&typeof u.email==='string'&&u.email==='boxtimur003@gmail.com';
function deadline(p,ms=8000){
  let t;return Promise.race([p,new Promise((_,reject)=>{t=setTimeout(()=>reject(unavailable()),ms)})]).finally(()=>clearTimeout(t));
}
const AUTH_INVALID=new Set(['auth/argument-error','auth/invalid-id-token','auth/id-token-expired','auth/id-token-revoked','auth/user-disabled','auth/user-not-found','auth/invalid-argument']);

/** Dependencies supplied by Firebase Admin in production, fake only in local tests. */
export function createAccess({verifyToken,firestoreGet,rtdbGet}){
  const readFs=(p)=>deadline(Promise.resolve().then(()=>firestoreGet(p)));
  const readDb=(p)=>deadline(Promise.resolve().then(()=>rtdbGet(p)));
  async function identity(header){
    if(typeof header!=='string'||header.length>12000||!/^Bearer [A-Za-z0-9._-]+$/.test(header))throw badIdentity();
    let user;
    try{user=await deadline(Promise.resolve().then(()=>verifyToken(header.slice(7))));}
    catch(e){if(AUTH_INVALID.has(e?.code))throw badIdentity();throw unavailable();}
    if(!user||typeof user.uid!=='string'||!UID.test(user.uid))throw badIdentity();
    return {uid:user.uid,email:user.email,email_verified:user.email_verified===true};
  }
  async function gate(user){
    const uid=user.uid;
    const [deletedFs,deletedDb,fsGate,dbGate]=await Promise.all([
      readFs(`deletedAccounts/${uid}`),readDb(`deletedAccounts/${uid}`),readFs('gate/main'),readDb('gate/on'),
    ]);
    if(deletedFs!==null||deletedDb!==null)throw deny();
    if(owner(user))return;
    if(fsGate?.on===true){
      const ok=await readFs(`gateOk/${uid}`);
      if(typeof fsGate.pin!=='string'||fsGate.pin.length<6||ok?.pin!==fsGate.pin)throw deny();
    }
    if(dbGate===true){
      const [pin,ok]=await Promise.all([readDb('gate/pin'),readDb(`gate/ok/${uid}`)]);
      if(typeof pin!=='string'||pin.length<6||ok!==pin)throw deny();
    }
  }
  async function authorize(user,scope,write=false){
    try{
      if(!user||!UID.test(user.uid)||!normalizeScope(scope))throw deny();
      await gate(user);
      // The public client flag is not an authorization boundary. Verify it here too,
      // both before accepting bytes and before committing. Reads continue after rollback.
      if(write){
        const config=await readFs('config/chatMedia');
        if(config?.protocol!==1||config?.enabled!==true)throw new MediaError(503,'Новое хранилище ещё не включено.');
      }
      const uid=user.uid;
      if(scope.type==='dm'){
        const f=await readFs(`friendships/${scope.chatId}`);
        if(f?.status!=='accepted'||!Array.isArray(f.users)||f.users.length!==2||f.users[0]===f.users[1]||!f.users.every(v=>typeof v==='string'&&UID.test(v))||!f.users.includes(uid)||[...f.users].sort().join('_')!==scope.chatId)throw deny();
      }else{
        const {groupId:g,channelId:c}=scope;
        const [member,group,channel]=await Promise.all([readDb(`groupMembers/${g}/${uid}`),readDb(`groups/${g}`),readDb(`channels/${g}/${c}`)]);
        if(!member||typeof member.name!=='string'||!group||typeof group.owner!=='string'||channel?.type!=='text')throw deny();
        if(write){
          const settings=await readDb(`groupSettings/${g}`);
          if(settings?.membersSend===false&&group.owner!==uid){
            const admin=await readDb(`groupAdmins/${g}/${uid}`);
            if(!admin||typeof admin!=='object')throw deny();
          }
        }
      }
    }catch(e){if(e instanceof MediaError)throw e;throw unavailable();}
  }
  return {identity,authorize};
}
