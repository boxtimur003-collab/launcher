import {callVps} from './bridge.js';

export function isAccountOwner(user){
  return !!user?.uid&&user.emailVerified===true&&typeof user.email==='string'&&user.email.toLowerCase()==='boxtimur003@gmail.com';
}
// Messages never echo Google tokens, account records, raw server diagnostics or internal endpoints.
export function accountErrorMessage(error,operation='list'){
  const code=error?.code||'';
  if(code==='auth/popup-closed-by-user'||code==='auth/cancelled-popup-request')return 'Подтверждение отменено. Можно попробовать ещё раз.';
  if(['auth/popup-blocked','auth/operation-not-supported-in-this-environment','auth/unauthorized-domain'].includes(code))return 'Не удалось открыть окно Google. Разрешите всплывающие окна в браузере.';
  if(code==='accounts/reauth'||code==='auth/requires-recent-login')return 'Доступ Google истёк. Подтвердите его ещё раз.';
  if(code==='accounts/google-denied'||code==='auth/user-mismatch')return 'Google не разрешил чтение списка. Проверьте, что выбран аккаунт владельца и ему выданы права.';
  if(code==='auth/network-request-failed'||error?.name==='TimeoutError'||error?.name==='AbortError'||error instanceof TypeError)return 'Нет связи с сервисом. Проверьте интернет и повторите.';
  if(code==='accounts/owner')return 'Управление доступно только подтверждённому владельцу.';
  return operation==='delete'?'Не удалось подтвердить удаление. Обновите список перед повторной попыткой.':'Не удалось загрузить список аккаунтов. Попробуйте ещё раз.';
}
function issue(code){return Object.assign(new Error(accountErrorMessage({code})),{code});}
function validatePage(body,user){
  if(!body||!Array.isArray(body.accounts)||body.accounts.length>100||body.accounts.some(a=>!a||typeof a.uid!=='string'||!a.uid||typeof a.name!=='string'||typeof a.email!=='string'||typeof a.provider!=='string')||
    (body.nextPageToken!=null&&(typeof body.nextPageToken!=='string'||body.nextPageToken.length>4096)))throw issue('accounts/invalid-response');
  return {accounts:body.accounts.map(a=>({uid:a.uid,email:a.email,name:a.name,provider:a.provider,verified:a.verified===true,disabled:a.disabled===true,registered:typeof a.registered==='string'?a.registered:'',lastSignIn:typeof a.lastSignIn==='string'?a.lastSignIn:'',protected:a.protected===true||a.uid===user.uid||a.email.toLowerCase()===user.email.toLowerCase()})),nextPageToken:body.nextPageToken||null};
}
// Existing authenticated server is the normal route. Scoped Google OAuth is a
// separate explicit fallback selected by the owner (never triggered automatically).
export async function accountCall(user,data,D,db,options={}){
  if(!isAccountOwner(user))throw issue('accounts/owner');
  if(data.action!=='list'||!options.getOAuthToken){
    const result=await callVps(D,db,user,data);
    return data.action==='list'?validatePage(result,user):result;
  }
  const token=await options.getOAuthToken();
  if(!token)throw issue('accounts/reauth');
  const url=new URL('https://identitytoolkit.googleapis.com/v1/projects/launcher-timor/accounts:batchGet');
  url.searchParams.set('maxResults','100');
  url.searchParams.set('fields','users(localId,email,displayName,emailVerified,disabled,createdAt,lastLoginAt,providerUserInfo(providerId)),nextPageToken');
  if(data.pageToken)url.searchParams.set('nextPageToken',data.pageToken);
  const response=await fetch(url,{headers:{Authorization:'Bearer '+token},cache:'no-store',signal:globalThis.AbortSignal.timeout(20000)});
  if(response.status===401)throw issue('accounts/reauth');
  if(response.status===403)throw issue('accounts/google-denied');
  if(!response.ok)throw issue('accounts/unavailable');
  const body=await response.json();
  if(!body||typeof body!=='object'||(body.users!=null&&!Array.isArray(body.users)))throw issue('accounts/invalid-response');
  const toDate=v=>{const d=new Date(Number(v));return v&&Number.isFinite(d.getTime())?d.toISOString():'';};
  const accounts=(body.users||[]).filter(u=>typeof u.localId==='string').map(u=>({uid:u.localId,email:u.email||'',name:u.displayName||'',verified:!!u.emailVerified,disabled:!!u.disabled,registered:toDate(u.createdAt),lastSignIn:toDate(u.lastLoginAt),protected:u.localId===user.uid||u.email?.toLowerCase()===user.email.toLowerCase(),provider:(u.providerUserInfo||[]).map(p=>p.providerId).join(', ')||'anonymous'}));
  if(options.getProfileName)for(let i=0;i<accounts.length;i+=8)await Promise.all(accounts.slice(i,i+8).map(async a=>{try{const name=await options.getProfileName(a.uid);if(typeof name==='string'&&name)a.name=name}catch{}}));
  return validatePage({accounts,nextPageToken:body.nextPageToken||null},user);
}
