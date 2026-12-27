import {randomBytes} from 'node:crypto';
import {generateOfflineCoreConfig} from './coreConfig';
import {validateRouting} from '../../shared/vpnPlan';
export type LocalProxyCredentials={host:'127.0.0.1';port:number;username:string;password:string};
const invalid=()=>new Error('Локальный прокси VPN недоступен.');
/** Only main process. Credentials protect the local endpoint, not the upstream profile. */
export function newProxyCredentials(port:number):LocalProxyCredentials{
  if(!Number.isInteger(port)||port<1024||port>65535)throw invalid();
  return {host:'127.0.0.1',port,username:randomBytes(16).toString('hex'),password:randomBytes(32).toString('hex')};
}
/** Local clients must explicitly configure this proxy. No OS proxy/TUN/default-route changes. */
export function generateLocalProxyConfig(link:unknown,routes:unknown,creds:LocalProxyCredentials):string{
  const routing=validateRouting(routes);
  if(!routing||routing.mode!=='proxy'||routing.rules.some(r=>r.kind!=='domain')||creds.host!=='127.0.0.1'||!Number.isInteger(creds.port)||creds.port<1024||creds.port>65535||!(/^[a-f0-9]{32}$/).test(creds.username)||!(/^[a-f0-9]{64}$/).test(creds.password))throw invalid();
  const base=JSON.parse(generateOfflineCoreConfig(link,routing));
  return JSON.stringify({...base,inbounds:[{type:'mixed',tag:'local-proxy',listen:creds.host,listen_port:creds.port,users:[{username:creds.username,password:creds.password}],set_system_proxy:false}]});
}
