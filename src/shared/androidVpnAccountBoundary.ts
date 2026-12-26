/** Optional hard-disabled Android VPN invalidation seam. A native bridge reset can never grant access.
 * Bound the optional callback so older APKs or absent native bridge cannot block ordinary auth. */
export const ANDROID_VPN_NATIVE_ACCOUNT_READY=false as const;
export type AndroidVpnCancelReply={closed:boolean;available:false};
export async function boundedAndroidVpnCancel(cancel:()=>Promise<unknown>,deadlineMs=750):Promise<boolean>{
 let timer:ReturnType<typeof setTimeout>|undefined;
 try{
  const result=await Promise.race([cancel(),new Promise<null>(r=>{timer=setTimeout(()=>r(null),deadlineMs);})]);
  return !!result&&typeof result==='object'&&Object.keys(result).length===2&&('closed' in result)&&('available' in result)&&result.closed===true&&result.available===false;
 }catch{return false;}finally{if(timer!==undefined)clearTimeout(timer);}
}
