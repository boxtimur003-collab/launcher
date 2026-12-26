import {decodeVpnRequest,type VpnLocalStatus,type VpnRuntimeStatus} from '../../shared/vpnLocalApi';

type LockedReply={ok:true;data:VpnLocalStatus|VpnRuntimeStatus}|{ok:false;error:string};

/** Current production policy: no native-verified Firebase account + entitlement
 * binding exists. A renderer may never unlock a Windows-user-wide vault. Keep
 * all existing encrypted files untouched and expose only a categorical status.
 * The old LocalVpnSession remains a synthetic-test building block, not production
 * IPC. A future adapter must bind an account-scoped vault and verified lease;
 * don't replace this with a renderer boolean or a rollout switch. */
export function lockedAccountVpnRequest(raw:unknown):LockedReply{
  const request=decodeVpnRequest(raw);
  if(request?.op==='status'||request?.op==='disable')return {ok:true,data:{available:false,enabled:false}};
  if(request?.op==='connection')return {ok:true,data:{available:false,state:'unavailable'}};
  return {ok:false,error:'VPN закрыт до проверки привязки аккаунта.'};
}
