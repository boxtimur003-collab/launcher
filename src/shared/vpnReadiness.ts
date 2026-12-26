/** A read-only readiness page contains no profile or entitlement data.
 * UI visibility is not an authorization check for VPN operations. */
export function canShowVpnReadiness(platform:string,gateOpen:boolean,sessionReady:boolean):boolean{
  return platform.startsWith('Win')&&gateOpen&&sessionReady;
}
