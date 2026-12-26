import type { TurnServer } from '../../src/shared/turn';
export type TurnTestResult = { status: 'ok'|'no-relay'|'transfer-failed'|'cancelled'|'busy'|'unconfigured'; relay: number; delivered: number; latencyMs: number|null; iceErrorCodes: number[]; iceErrorPeers: number };
export function canRunTurnSelfTest(account: {uid: string; email: string|null; emailVerified: boolean}|null|undefined, user: {uid:string; email:string|null; emailVerified:boolean; isAnonymous?:boolean}|null|undefined): boolean;
export function selfTestServers(cloud: TurnServer|null|undefined): RTCIceServer[];
export function testTurnRelay(cloud: TurnServer|null|undefined, options?: {signal?: AbortSignal; timeoutMs?: number; makePeer?: (cfg: RTCConfiguration)=>RTCPeerConnection}): Promise<TurnTestResult>;
export function turnTestLabel(result: TurnTestResult): string;
