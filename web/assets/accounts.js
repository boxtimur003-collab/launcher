import {callVps} from './bridge.js';
// Prefer the official OAuth-protected account directory. Access is explicitly
// requested by the verified owner, held in memory only, and checked by IAM.
export async function accountCall(user,data,D,db,options={}){
  if(!user?.uid||!user.emailVerified||user.email?.toLowerCase()!=='boxtimur003@gmail.com')throw Error('Доступ только владельцу.');
  if(data.action!=='list'||!options.getOAuthToken)return callVps(D,db,user,data);
  const token=await options.getOAuthToken();
  if(!token)throw Error('Не получено разрешение Google на чтение аккаунтов.');
  const url=new URL('https://identitytoolkit.googleapis.com/v1/projects/launcher-timor/accounts:batchGet');
  url.searchParams.set('maxResults','100');
  url.searchParams.set('fields','users(localId,email,displayName,emailVerified,disabled,createdAt,lastLoginAt,providerUserInfo(providerId)),nextPageToken');
  if(data.pageToken)url.searchParams.set('nextPageToken',data.pageToken);
  const response=await fetch(url,{headers:{Authorization:'Bearer '+token},cache:'no-store',signal:globalThis.AbortSignal.timeout(20000)});
  const body=await response.json().catch(()=>({}));
  if(!response.ok)throw Error('Google Auth: HTTP '+response.status+' · '+(body.error?.message||'Доступ к списку не получен.'));
  const accounts=(body.users||[]).filter(u=>typeof u.localId==='string').map(u=>({uid:u.localId,email:u.email||'',name:u.displayName||'',verified:!!u.emailVerified,disabled:!!u.disabled,registered:u.createdAt?new Date(Number(u.createdAt)).toISOString():'',lastSignIn:u.lastLoginAt?new Date(Number(u.lastLoginAt)).toISOString():'',protected:u.localId===user.uid||u.email?.toLowerCase()===user.email.toLowerCase(),provider:(u.providerUserInfo||[]).map(p=>p.providerId).join(', ')||'anonymous'}));
  if(options.getProfileName)for(let i=0;i<accounts.length;i+=8)await Promise.all(accounts.slice(i,i+8).map(async a=>{try{const name=await options.getProfileName(a.uid);if(name)a.name=name}catch{}}));
  return {accounts,nextPageToken:body.nextPageToken||null};
}
